<?php
/**
 * Locks a chunk file, and deletes it once another process waits for the lock.
 *
 * Does what a request does that cancels an upload while a chunk comes in.
 *
 * Usage: php tests/stubs/cancel-locked-upload.php <chunk file> <ID of the process to wait for>
 *
 * @package uploads-unleashed
 */

declare( strict_types = 1 );

// phpcs:disable WordPress.WP.AlternativeFunctions, WordPress.Security.ValidatedSanitizedInput -- WordPress isn't loaded.

$chunk_path = $_SERVER['argv'][1];
$process_id = $_SERVER['argv'][2];

$handle = fopen( $chunk_path, 'ab' );
flock( $handle, LOCK_EX );
echo "locked\n";

// Linux lists processes that wait for a lock with an arrow.
$deadline = time() + 10;
do {
	usleep( 10000 );
	$waiting = 1 === preg_match( '/-> FLOCK .* ' . $process_id . ' /', (string) file_get_contents( '/proc/locks' ) );
} while ( ! $waiting && time() < $deadline );

unlink( $chunk_path );
exit( $waiting ? 0 : 1 );
