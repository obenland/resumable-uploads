<?php
/**
 * Opens one of the plugin's files without WordPress and fails unless it stops right away.
 *
 * PHPUnit can't do this, since WordPress is always loaded there.
 *
 * Usage: XDEBUG_MODE=coverage php tests/direct-access.php <plugin file> <out.cov>
 *
 * @package uploads-unleashed
 */

declare( strict_types = 1 );

require dirname( __DIR__ ) . '/vendor/autoload.php';

$plugin_file = dirname( __DIR__ ) . '/' . $argv[1];

$filter = new \SebastianBergmann\CodeCoverage\Filter();
$filter->includeFile( $plugin_file );

$coverage = new \SebastianBergmann\CodeCoverage\CodeCoverage(
	( new \SebastianBergmann\CodeCoverage\Driver\Selector() )->forLineCoverage( $filter ),
	$filter
);
$coverage->start( 'direct-access' );

register_shutdown_function(
	static function () use ( $coverage, $argv ): void {
		$coverage->stop();
		( new \SebastianBergmann\CodeCoverage\Report\PHP() )->process( $coverage, $argv[2] );
	}
);

require $plugin_file;

fwrite( STDERR, "{$argv[1]} kept running without WordPress.\n" ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fwrite -- WordPress isn't loaded.
exit( 1 );
