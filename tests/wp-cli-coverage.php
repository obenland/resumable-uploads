<?php
/**
 * Counts the lines of the plugin file that only run under WP-CLI, which PHPUnit doesn't load.
 *
 * Usage: WP_CLI_COVERAGE=<out.cov> XDEBUG_MODE=coverage wp tus list --require=tests/wp-cli-coverage.php
 *
 * @package uploads-unleashed
 */

declare( strict_types = 1 );

require dirname( __DIR__ ) . '/vendor/autoload.php';

// Load the plugin whether or not the site has activated it.
WP_CLI::add_wp_hook(
	'muplugins_loaded',
	static function (): void {
		$plugin_file = dirname( __DIR__ ) . '/uploads-unleashed.php';

		$filter = new \SebastianBergmann\CodeCoverage\Filter();
		$filter->includeFile( $plugin_file );

		$coverage = new \SebastianBergmann\CodeCoverage\CodeCoverage(
			( new \SebastianBergmann\CodeCoverage\Driver\Selector() )->forLineCoverage( $filter ),
			$filter
		);
		$coverage->start( 'wp-cli' );

		require_once $plugin_file;

		$coverage->stop();
		( new \SebastianBergmann\CodeCoverage\Report\PHP() )->process( $coverage, (string) getenv( 'WP_CLI_COVERAGE' ) );
	}
);
