import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for end-to-end tests against the wp-env environment.
 *
 * The wp-env default port is 8888; override with `WP_ENV_PORT` to test
 * against a different port.
 */
export default defineConfig( {
	testDir: './tests/e2e',
	fullyParallel: false,
	forbidOnly: !! process.env.CI,
	workers: 1,
	// Uploads of several chunks take a while on a busy machine.
	timeout: 90000,
	expect: { timeout: 15000 },
	reporter: process.env.CI
		? [ [ 'github' ], [ 'html', { open: 'never' } ] ]
		: 'html',
	use: {
		baseURL: `http://localhost:${ process.env.WP_ENV_PORT ?? '8888' }`,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
		video: 'retain-on-failure',
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices[ 'Desktop Chrome' ] },
		},
	],
} );
