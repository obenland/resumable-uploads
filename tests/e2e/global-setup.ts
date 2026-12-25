import { expect, request } from '@playwright/test';
import type { FullConfig } from '@playwright/test';

/**
 * Logs in once for all tests, and deletes the files they uploaded at the end.
 *
 * Sends the login form as a request: the login screen moves the focus shortly
 * after it loads, which can put the typed password into the username field.
 *
 * @param config Playwright configuration.
 * @return Function that cleans up after the last test.
 */
export default async function globalSetup( config: FullConfig ) {
	const { baseURL, storageState } = config.projects[ 0 ].use;
	const admin = await request.newContext( { baseURL } );
	const login = await admin.post( '/wp-login.php', {
		form: { log: 'admin', pwd: 'password' },
		maxRedirects: 0,
	} );
	expect( login.status() ).toBe( 302 );
	await admin.storageState( { path: storageState as string } );

	const startedAt = Date.parse( login.headers().date );
	const nonce = await admin.get(
		'/wp-admin/admin-ajax.php?action=rest-nonce'
	);
	const headers = { 'X-WP-Nonce': await nonce.text() };

	return async () => {
		let uploaded: Array< { id: number; date_gmt: string } >;
		do {
			const attachments = await admin.get(
				'/?rest_route=/wp/v2/media&per_page=100&_fields=id,date_gmt',
				{ headers }
			);
			expect( attachments.status() ).toBe( 200 );
			uploaded = ( await attachments.json() ).filter(
				( { date_gmt: date }: { date_gmt: string } ) =>
					Date.parse( `${ date }Z` ) >= startedAt
			);
			await Promise.all(
				uploaded.map( async ( { id } ) => {
					const deleted = await admin.delete(
						`/?rest_route=/wp/v2/media/${ id }&force=true`,
						{ headers }
					);
					expect( deleted.ok() ).toBe( true );
				} )
			);
		} while ( uploaded.length );
	};
}
