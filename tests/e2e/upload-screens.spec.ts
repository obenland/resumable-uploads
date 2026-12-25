import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
	TUS_CHUNK_SIZE,
	createTextFile,
	getAttachment,
	getAttachmentFileSize,
	gotoMediaNew,
	loginAsAdmin,
	recordTusRequests,
	test,
	uniqueFilename,
	waitForMediaNewUpload,
} from './utils';

/**
 * Large uploads through the screens the readme lists, as a user sees them.
 */

/**
 * Opens a new post with an empty block of the given type.
 *
 * @param page Playwright `page` fixture, logged in.
 * @param name Block name, e.g. `core/file`.
 */
async function openEditorWithBlock( page: Page, name: string ) {
	await page.goto( '/wp-admin/post-new.php' );
	await page.waitForFunction( () =>
		( window as any ).wp?.data
			?.select( 'core/editor' )
			?.getCurrentPostId?.()
	);
	await page.evaluate( ( blockName ) => {
		const { data, blocks } = ( window as any ).wp;
		data.dispatch( 'core/preferences' ).set(
			'core/edit-post',
			'welcomeGuide',
			false
		);
		data.dispatch( 'core/block-editor' ).insertBlocks(
			blocks.createBlock( blockName )
		);
	}, name );
}

/**
 * Returns the attachment ID of the first block in the editor.
 *
 * @param page Playwright `page` fixture, in the block editor.
 * @return Attachment ID, or undefined while the block has none.
 */
function getBlockAttachmentId( page: Page ): Promise< number | undefined > {
	return page.evaluate(
		() =>
			( window as any ).wp.data
				.select( 'core/block-editor' )
				.getBlocks()[ 0 ]?.attributes.id
	);
}

test.beforeEach( async ( { page } ) => {
	await loginAsAdmin( page );
} );

for ( const { name, extension, mimeType, content } of [
	{
		name: 'core/file',
		extension: 'txt',
		mimeType: 'text/plain',
		content: 'Unleashed\n',
	},
	{
		name: 'core/audio',
		extension: 'mp3',
		mimeType: 'audio/mpeg',
		content: '\0',
	},
	{
		name: 'core/video',
		extension: 'mp4',
		mimeType: 'video/mp4',
		content: '\0',
	},
] ) {
	test( `the ${ name } block shows a large file uploaded to it`, async ( {
		page,
	} ) => {
		const size = TUS_CHUNK_SIZE + 1024;
		const requests = recordTusRequests( page );
		await openEditorWithBlock( page, name );

		await page
			.frameLocator( 'iframe[name="editor-canvas"]' )
			.locator( 'input[type="file"]' )
			.setInputFiles( {
				name: uniqueFilename( 'block', extension ),
				mimeType,
				buffer: Buffer.alloc( size, content ),
			} );

		await expect
			.poll( () => getBlockAttachmentId( page ), { timeout: 30000 } )
			.toBeGreaterThan( 0 );
		expect( requests.creations ).toHaveLength( 1 );

		const id = ( await getBlockAttachmentId( page ) ) as number;
		expect(
			await getAttachmentFileSize( page, await getAttachment( page, id ) )
		).toBe( size );
	} );
}

test( 'the media modal inserts a large file uploaded in it', async ( {
	page,
}, testInfo ) => {
	const filename = uniqueFilename( 'modal', 'txt' );
	const filePath = await createTextFile(
		testInfo,
		filename,
		TUS_CHUNK_SIZE + 1024
	);
	const requests = recordTusRequests( page );
	await openEditorWithBlock( page, 'core/file' );
	const canvas = page.frameLocator( 'iframe[name="editor-canvas"]' );

	await canvas.getByRole( 'button', { name: 'Media Library' } ).click();
	const modal = page.getByRole( 'dialog' );
	await modal.getByRole( 'tab', { name: 'Upload files' } ).click();
	await modal
		.locator( '.moxie-shim input[type="file"]' )
		.first()
		.setInputFiles( filePath );
	const select = modal.getByRole( 'button', { name: 'Select', exact: true } );
	await expect( select ).toBeEnabled( { timeout: 30000 } );
	await select.click();

	await expect
		.poll( () => getBlockAttachmentId( page ) )
		.toBeGreaterThan( 0 );
	expect( requests.creations ).toHaveLength( 1 );
} );

test( 'a large file shows up in the media grid it was uploaded in', async ( {
	page,
}, testInfo ) => {
	const filename = uniqueFilename( 'grid', 'txt' );
	const filePath = await createTextFile(
		testInfo,
		filename,
		TUS_CHUNK_SIZE + 1024
	);
	const requests = recordTusRequests( page );
	await page.goto( '/wp-admin/upload.php?mode=grid' );
	await page.locator( '.page-title-action' ).click();

	await page
		.locator( '.moxie-shim input[type="file"]' )
		.first()
		.setInputFiles( filePath );

	await expect(
		page.getByRole( 'checkbox', { name: filename.replace( '.txt', '' ) } )
	).toBeVisible( { timeout: 30000 } );
	expect( requests.creations ).toHaveLength( 1 );
} );

test( 'a file keeps its original name as title', async ( {
	page,
}, testInfo ) => {
	const title = `Quarterly Report (Final) ${ Date.now() }`;
	const filePath = await createTextFile(
		testInfo,
		`${ title }.txt`,
		TUS_CHUNK_SIZE + 1024
	);

	await ( await gotoMediaNew( page ) ).setInputFiles( filePath );
	await waitForMediaNewUpload( page, `${ title }.txt` );
	await page.goto( '/wp-admin/upload.php?mode=list' );

	await expect(
		page.getByRole( 'link', { name: title, exact: true } )
	).toBeVisible();
} );
