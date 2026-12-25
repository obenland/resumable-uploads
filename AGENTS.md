# Uploads Unleashed

WordPress plugin that sends large media uploads through a [TUS](https://tus.io/) resumable upload REST API. By default, that’s files over 5 MB, or over the server’s own limit if that’s lower. Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together, [docs/hooks.md](docs/hooks.md) for the public hooks, and [CONTRIBUTING.md](CONTRIBUTING.md) for environment setup.

## Commands

```bash
npm run build          # webpack (src/ → build/) plus the minified tus-js-client
npm run lint           # phpcs, ESLint, package.json lint
npm run test:js        # Vitest
npm run start:tests && npm test   # PHPUnit in the wp-env tests environment (port 8889)
npm run test:multisite            # the same on multisite
npm run test:js:coverage          # Vitest, fails below 100% coverage
npm run start:tests -- --xdebug=coverage && npm run test:coverage # PHPUnit, fails below 100% coverage
npm run test:e2e:install          # once, installs Chromium
npm run start && npm run test:e2e # Playwright against wp-env (port 8888)
```

The checks on pull requests don’t use wp-env: `bin/install-wp-tests.sh` (PHPUnit) and `bin/start-e2e-wordpress.sh` (e2e) set up WordPress against a plain MySQL server, and work locally too (see CONTRIBUTING.md).

The plugin `require`s the generated `build/*.asset.php` files, so run `npm run build` before PHPUnit, the e2e tests, or loading the site from a fresh clone or worktree; otherwise it fatals.

The e2e tests run in parallel on one site, all signed in as the same admin. Give uploads unique names, don’t rely on what other tests leave behind, and set `lock: '-exclusive-'` on a test that changes the site for the others, like switching the plugin off.

To test resumable uploads, use a file over 5 MB, or return `0` from the `uploads_unleashed_resumable_threshold` filter. Smaller files go through WordPress’s regular upload and don’t test the plugin.

## Layout

- `uploads-unleashed.php`: bootstrap, script registration, and the `rest_pre_dispatch` filter that turns a `POST /wp/v2/media` with an `Upload-Length` header into a TUS upload.
- `includes/`: REST controller (`wp/v2/media/<uuid>`), upload sessions (transients), chunk storage (files), a subclass of core’s attachments controller for the finished file, and the `wp tus` command.
- `src/`: `tus-client.js` does the uploading, the other scripts connect it to core’s uploaders. `api-fetch.js` isn’t only for the editor: since WordPress 7.2, core also sends images from the Media Library through `apiFetch`.
- `tus-js-client` and `@uploads-unleashed/tus-client` are webpack externals, each loaded once as its own registered script. `tus-js-client` ships from the vendored `src/vendor/tus.js`, not from `node_modules`; when replacing that file, update its script version (`4.3.1`) in `uploads-unleashed.php`.

## Conventions

- WordPress coding standards; `phpcs` and ESLint must pass with no errors or warnings.
- New PHP files declare `declare( strict_types = 1 );` after the file docblock and type every parameter and return. Existing files stay as they are.
- The code must run on PHP 7.4 and WordPress 6.4. CI tests both, plus multisite and WordPress nightly (allowed to fail).
- New functions, classes, and hooks get `@since` set to the next minor version (`1.4.0` after `1.3.0`).
- New filters and actions are documented in `docs/hooks.md` and the Extension Points tables in `docs/ARCHITECTURE.md`.
- Comments: `/** */` docblocks on every function, class, property and constant; `/* */` for multi-line comments in a function body; never stack `//` lines.
- JS tests use Vitest, not Jest. `vitest.config.mjs` swaps `@wordpress/data`, `@wordpress/i18n` and `@wordpress/notices` for mocks, but `@uploads-unleashed/tus-client` is the real source; mock it with `vi.mock( '../../src/tus-client' )`. For a fresh module, call `vi.resetModules()` and re-`import()` it.
- The `overrides` in `package.json` bring security fixes to development tools that Dependabot can’t update. Those with a version range in their key only apply to that range of the parent package, so when an update leaves it, remove or adapt the override. Those without one, `markdownlint-cli` and `rimraf`, always apply, so remove them once `@wordpress/scripts` and `@wordpress/env` ask for these versions or newer ones.
- New top-level files or directories that shouldn’t ship to WordPress.org go in `.distignore`.

## Pull requests and releases

- The default branch is `trunk`. Releases are cut by pushing an `X.Y.Z` tag; `release.yml` bumps the plugin version and the changelog itself, so don’t edit either by hand.
- `README.md` is the WordPress.org page. Only a changed `Tested up to` is published as soon as it’s merged, like changes to `.wordpress-org/`; everything else in it goes out with the next release.
- Every PR gets exactly one changelog label: `enhancement`, `bug`, `documentation`, or `maintenance` (CI, tests, tooling). The changelog in the release notes and `README.md` is built from these labels and the PR titles, and the `Changelog label` check fails without one. Dependabot’s `dependencies` label keeps its PRs out of the changelog.
- The checks for coding standards, JavaScript tests, Playwright, and PHPUnit on PHP 7.4 and 8.4 are required. Don’t add `paths:` filters to their workflows or rename their jobs: a required check that never reports blocks the PR.
- Pin third-party actions to a full commit SHA with the version in a comment, set `persist-credentials: false` on checkouts, and give each workflow least-privilege `permissions:`.
- Dependabot PRs auto-merge through `dependabot-auto-merge.yml`; changes to workflows or the Dependabot config must keep that working.
