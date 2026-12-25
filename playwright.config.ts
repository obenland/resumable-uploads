import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for end-to-end tests against the wp-env environment.
 *
 * The wp-env default port is 8888; override with `WP_ENV_PORT` to test
 * against a different port.
 */
export default defineConfig( {
	testDir: './tests/e2e',
	globalSetup: './tests/e2e/global-setup.ts',
	fullyParallel: true,
	forbidOnly: !! process.env.CI,
	workers: 4,
	// Uploads of several chunks take a while on a busy machine.
	timeout: 90000,
	expect: { timeout: 15000 },
	reporter: process.env.CI
		? [ [ 'github' ], [ 'html', { open: 'never' } ] ]
		: 'html',
	use: {
		baseURL: `http://localhost:${ process.env.WP_ENV_PORT ?? '8888' }`,
		storageState: './test-results/admin.json',
		launchOptions: {
			// Avatars must not make a test wait for another server.
			args: [
				'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
			],
		},
		// Recording the DOM and a filmstrip slows the tests down a lot.
		trace: {
			mode: 'retain-on-failure',
			snapshots: { dom: false, aria: true },
			screenshots: false,
		},
		screenshot: 'only-on-failure',
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices[ 'Desktop Chrome' ] },
		},
	],
} );
