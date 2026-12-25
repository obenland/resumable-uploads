import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { test } from './utils';

/**
 * Switches the plugin on or off on the Plugins screen, unless it already is.
 *
 * @param page   Playwright `page` fixture, logged in.
 * @param action Link to use, `Activate` or `Deactivate`.
 */
async function switchPlugin(
	page: Page,
	action: 'Activate' | 'Deactivate'
): Promise< void > {
	const link = page.getByRole( 'link', {
		name: new RegExp( `^${ action } Uploads Unleashed` ),
	} );
	await page.goto( '/wp-admin/plugins.php' );
	if ( await link.isVisible() ) {
		await link.click();
		await expect(
			page.getByText( `Plugin ${ action.toLowerCase() }d.` )
		).toBeVisible();
	}
}

/**
 * Returns the maximum upload size that Media → Add New shows, in bytes.
 *
 * @param page Playwright `page` fixture, logged in.
 * @return Size in bytes.
 */
async function getMaximumUploadSize( page: Page ): Promise< number > {
	await page.goto( '/wp-admin/media-new.php' );
	const text = await page
		.getByText( 'Maximum upload file size:' )
		.first()
		.textContent();
	const [ , value, unit ] = /([\d.,]+) ([KMGT]?B)/.exec( text ?? '' ) ?? [];

	return (
		parseFloat( value.replace( ',', '' ) ) *
		1024 ** [ 'B', 'KB', 'MB', 'GB', 'TB' ].indexOf( unit )
	);
}

test.afterEach( async ( { page } ) => {
	await switchPlugin( page, 'Activate' );
} );

// Other tests need the plugin, so none may run at the same time.
test(
	'raises the maximum upload size as soon as the plugin is activated',
	{ lock: '-exclusive-' },
	async ( { page } ) => {
		await switchPlugin( page, 'Deactivate' );
		const withoutPlugin = await getMaximumUploadSize( page );
		expect( withoutPlugin ).toBeGreaterThan( 0 );

		await switchPlugin( page, 'Activate' );

		expect( await getMaximumUploadSize( page ) ).toBeGreaterThan(
			withoutPlugin
		);
	}
);
