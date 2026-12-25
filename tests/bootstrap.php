<?php
/**
 * PHPUnit bootstrap file.
 *
 * This file is excluded from the plugin distribution via .gitattributes using export-ignore.
 *
 * @package uploads-unleashed
 */

// phpcs:disable WordPress.Security.EscapeOutput.OutputNotEscaped -- CLI script, runs before WordPress loads.

$_tests_dir = getenv( 'WP_TESTS_DIR' );

if ( ! $_tests_dir ) {
	$_tests_dir = rtrim( sys_get_temp_dir(), '/\\' ) . '/wordpress-tests-lib';
}

// Forward custom PHPUnit Polyfills configuration to PHPUnit bootstrap file.
$_phpunit_polyfills_path = getenv( 'WP_TESTS_PHPUNIT_POLYFILLS_PATH' );
if ( false !== $_phpunit_polyfills_path ) {
	define( 'WP_TESTS_PHPUNIT_POLYFILLS_PATH', $_phpunit_polyfills_path );
}

if ( ! file_exists( "{$_tests_dir}/includes/functions.php" ) ) {
	echo "Could not find {$_tests_dir}/includes/functions.php, have you run bin/install-wp-tests.sh?" . PHP_EOL;
	exit( 1 );
}

// Give access to tests_add_filter() function.
require_once "{$_tests_dir}/includes/functions.php";

/**
 * Manually load the plugin being tested.
 */
function _manually_load_plugin() {
	require dirname( __DIR__ ) . '/uploads-unleashed.php';
}
tests_add_filter( 'muplugins_loaded', '_manually_load_plugin' );

$_coverage_file = getenv( 'BOOTSTRAP_COVERAGE' );

// PHPUnit only counts lines that run during a test, so count those that run while WordPress loads here.
if ( $_coverage_file ) {
	require_once dirname( __DIR__ ) . '/vendor/autoload.php';

	$_filter = new \SebastianBergmann\CodeCoverage\Filter();
	$_filter->includeDirectory( dirname( __DIR__ ) . '/includes' );
	$_filter->includeFile( dirname( __DIR__ ) . '/uploads-unleashed.php' );

	$_coverage = new \SebastianBergmann\CodeCoverage\CodeCoverage(
		( new \SebastianBergmann\CodeCoverage\Driver\Selector() )->forLineCoverage( $_filter ),
		$_filter
	);
	$_coverage->start( 'bootstrap' );
}

// Start up the WP testing environment.
require "{$_tests_dir}/includes/bootstrap.php";

if ( $_coverage_file ) {
	$_coverage->stop();
	( new \SebastianBergmann\CodeCoverage\Report\PHP() )->process( $_coverage, $_coverage_file );
}
