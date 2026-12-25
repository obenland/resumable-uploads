import { createHash } from 'node:crypto';
import { expect } from '@playwright/test';
import { test, uniqueFilename } from './utils';

/**
 * The upload endpoint as other TUS clients use it, without the plugin's scripts.
 */
test.describe( 'TUS endpoint', () => {
	const collection = '/?rest_route=/wp/v2/media';
	const content = Buffer.from( 'First half. Second half.' );
	let headers: Record< string, string >;

	test.beforeEach( async ( { page } ) => {
		const nonce = await page.request.get(
			'/wp-admin/admin-ajax.php?action=rest-nonce'
		);
		headers = {
			'Tus-Resumable': '1.0.0',
			'X-WP-Nonce': await nonce.text(),
		};
	} );

	test( 'announces what it supports', async ( { page } ) => {
		const response = await page.request.fetch( collection, {
			method: 'OPTIONS',
		} );

		expect( response.headers() ).toMatchObject( {
			'tus-version': '1.0.0',
			'tus-extension': 'creation,expiration,termination,checksum',
			'tus-checksum-algorithm': 'sha256,sha1,md5',
		} );
	} );

	test( 'takes a file in checksummed chunks', async ( { page } ) => {
		const filename = uniqueFilename( 'protocol', 'txt' );
		const created = await page.request.post( collection, {
			headers: {
				...headers,
				'Upload-Length': String( content.length ),
				'Upload-Metadata': `filename ${ Buffer.from(
					filename
				).toString( 'base64' ) }`,
			},
		} );
		expect( created.status() ).toBe( 201 );
		const { location } = created.headers();

		const sendChunk = ( offset: number, chunk: Buffer, sum = chunk ) =>
			page.request.patch( location, {
				headers: {
					...headers,
					'Content-Type': 'application/offset+octet-stream',
					'Upload-Offset': String( offset ),
					'Upload-Checksum': `sha256 ${ createHash( 'sha256' )
						.update( sum )
						.digest( 'base64' ) }`,
				},
				data: chunk,
			} );
		const first = content.subarray( 0, 12 );
		const second = content.subarray( 12 );

		expect( ( await sendChunk( 0, first ) ).status() ).toBe( 204 );

		// A damaged chunk is refused, so the upload stays where it was.
		expect( ( await sendChunk( 12, second, first ) ).status() ).toBe( 460 );
		const state = await page.request.head( location, { headers } );
		expect( state.headers()[ 'upload-offset' ] ).toBe( '12' );

		const finished = await sendChunk( 12, second );
		expect( finished.status() ).toBe( 200 );
		const file = await page.request.get(
			( await finished.json() ).source_url
		);
		expect( await file.body() ).toEqual( content );
	} );
} );
