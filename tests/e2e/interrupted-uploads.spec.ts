import { expect } from '@playwright/test';
import {
	TUS_CHUNK_SIZE,
	TUS_UPLOAD_URL,
	countStoredUploads,
	createTextFile,
	getAttachment,
	getAttachmentFileSize,
	gotoMediaNew,
	interruptUpload,
	pluploadInput,
	recordTusRequests,
	test,
	uniqueFilename,
	useFileInput,
	waitForMediaNewUpload,
} from './utils';

/**
 * What users can do about an upload that was cut off: resume it from each
 * screen that offers it, or discard it.
 */
test.describe( 'Interrupted uploads', () => {
	const size = 2 * TUS_CHUNK_SIZE + 1024;
	test( 'continue when the same file is selected again', async ( {
		page,
	}, testInfo ) => {
		const filename = uniqueFilename( 'reselect', 'txt' );
		const filePath = await createTextFile( testInfo, filename, size );
		await interruptUpload( page, filePath );

		const requests = recordTusRequests( page );
		await ( await gotoMediaNew( page ) ).setInputFiles( filePath );
		const id = await waitForMediaNewUpload( page, filename );

		expect( requests.creations ).toHaveLength( 0 );
		expect( requests.patches[ 0 ].headers()[ 'upload-offset' ] ).toBe(
			String( TUS_CHUNK_SIZE )
		);
		expect(
			await getAttachmentFileSize( page, await getAttachment( page, id ) )
		).toBe( size );
		await expect(
			page.getByRole( 'region', { name: 'Pending uploads' } )
		).toBeHidden();
	} );

	test( 'are announced in the Media Library with a link to resume them', async ( {
		page,
	}, testInfo ) => {
		const filename = uniqueFilename( 'notice', 'txt' );
		const notice = page.getByText( 'You have interrupted uploads.' );
		await page.goto( '/wp-admin/upload.php' );
		await expect( notice ).toBeHidden();

		await interruptUpload(
			page,
			await createTextFile( testInfo, filename, size )
		);
		await page.goto( '/wp-admin/upload.php' );
		await expect( notice ).toBeVisible();
		await page.getByRole( 'link', { name: 'Resume uploads' } ).click();

		await expect(
			page.getByRole( 'button', {
				name: `Resume upload of ${ filename }`,
			} )
		).toBeVisible();
	} );

	test( 'can be resumed without leaving the block editor', async ( {
		page,
	}, testInfo ) => {
		const filename = uniqueFilename( 'editor-resume', 'txt' );
		const filePath = await createTextFile( testInfo, filename, size );
		await interruptUpload( page, filePath );

		await page.goto( '/wp-admin/post-new.php' );
		await page.waitForFunction( () =>
			( window as any ).wp?.data
				?.select( 'core/editor' )
				?.getCurrentPostId?.()
		);
		await page.evaluate( () =>
			( window as any ).wp.data
				.dispatch( 'core/preferences' )
				.set( 'core/edit-post', 'welcomeGuide', false )
		);
		await expect(
			page
				.getByTestId( 'snackbar' )
				.filter( { hasText: 'You have 1 interrupted upload.' } )
		).toBeVisible();

		const requests = recordTusRequests( page );
		const fileChooser = page.waitForEvent( 'filechooser' );
		await page.getByRole( 'button', { name: 'Resume uploads' } ).click();
		await ( await fileChooser ).setFiles( filePath );

		await expect(
			page.getByTestId( 'snackbar' ).filter( {
				hasText: `${ filename } was uploaded to the media library.`,
			} )
		).toBeVisible( { timeout: 30000 } );
		expect( requests.creations ).toHaveLength( 0 );
		expect( requests.patches[ 0 ].headers()[ 'upload-offset' ] ).toBe(
			String( TUS_CHUNK_SIZE )
		);
		expect( await countStoredUploads( page ) ).toBe( 0 );
	} );

	test( 'of the same file are resumed one by one, as chosen', async ( {
		page,
	}, testInfo ) => {
		const filename = uniqueFilename( 'twice', 'txt' );
		const filePath = await createTextFile( testInfo, filename, size );
		await useFileInput( page );
		await interruptUpload( page, filePath );

		// Like WooCommerce for downloadable files. Uploads with other params don't continue the first one.
		await interruptUpload( page, filePath, async () => {
			await page.goto( '/wp-admin/upload.php?mode=grid' );
			await expect( pluploadInput( page ) ).toBeAttached();
			await page.evaluate( () =>
				( window as any ).wp.media.frame.uploader.uploader.param(
					'type',
					'downloadable_product'
				)
			);
			return pluploadInput( page );
		} );

		await gotoMediaNew( page );
		const uploadUrls = await page.evaluate( () =>
			( window as any ).uploadsUnleashed.tusClient
				.getPendingUploads()
				.map( ( { uploadUrl }: { uploadUrl: string } ) => uploadUrl )
		);
		const resume = page.getByRole( 'button', {
			name: `Resume upload of ${ filename }`,
		} );
		await expect( resume ).toHaveCount( 2 );

		const requests = recordTusRequests( page );
		const resumeLast = async () => {
			const fileChooser = page.waitForEvent( 'filechooser' );
			await resume.last().click();
			await ( await fileChooser ).setFiles( filePath );
		};
		const resumedUrls = () => [
			...new Set( requests.patches.map( ( request ) => request.url() ) ),
		];

		await resumeLast();
		await expect.poll( resumedUrls ).toEqual( [ uploadUrls[ 1 ] ] );
		await expect( resume ).toHaveCount( 1 );

		await resumeLast();
		await expect
			.poll( resumedUrls )
			.toEqual( [ uploadUrls[ 1 ], uploadUrls[ 0 ] ] );
		await expect.poll( () => countStoredUploads( page ) ).toBe( 0 );
		expect( requests.creations ).toHaveLength( 0 );
	} );

	test( 'do not resume with a different file', async ( {
		page,
	}, testInfo ) => {
		const filename = uniqueFilename( 'mismatch', 'txt' );
		const otherPath = await createTextFile(
			testInfo,
			uniqueFilename( 'other', 'txt' ),
			1024
		);
		await useFileInput( page );
		await interruptUpload(
			page,
			await createTextFile( testInfo, filename, size )
		);

		const requests = recordTusRequests( page );
		const resume = page.getByRole( 'button', {
			name: `Resume upload of ${ filename }`,
		} );
		const fileChooser = page.waitForEvent( 'filechooser' );
		await resume.click();
		await ( await fileChooser ).setFiles( otherPath );

		await expect(
			page
				.getByRole( 'region', { name: 'Pending uploads' } )
				.getByText( `Please select the original file: ${ filename }` )
		).toBeVisible();
		await expect( resume ).toBeVisible();
		expect( requests.all ).toHaveLength( 0 );
	} );

	test( 'are deleted from the server when discarded', async ( {
		page,
	}, testInfo ) => {
		const filename = uniqueFilename( 'discard', 'txt' );
		await interruptUpload(
			page,
			await createTextFile( testInfo, filename, size )
		);

		const region = page.getByRole( 'region', { name: 'Pending uploads' } );
		const discard = region.getByRole( 'button', {
			name: `Discard upload of ${ filename }`,
		} );
		const deleted = page.waitForResponse(
			( response ) => 'DELETE' === response.request().method()
		);
		await discard.click();
		await region
			.getByRole( 'group' )
			.getByRole( 'button', { name: `Discard upload of ${ filename }` } )
			.click();

		const response = await deleted;
		expect( response.status() ).toBe( 204 );
		await expect( region ).toBeHidden();
		expect( await countStoredUploads( page ) ).toBe( 0 );

		// The upload can't be continued anymore.
		const { 'x-wp-nonce': nonce } = response.request().headers();
		const status = await page.request.head( response.url(), {
			headers: { 'X-WP-Nonce': nonce },
		} );
		expect( status.status() ).toBe( 404 );
	} );

	test( 'do not include an upload that is running in another tab', async ( {
		page,
		context,
	}, testInfo ) => {
		const interrupted = uniqueFilename( 'interrupted', 'txt' );
		await interruptUpload(
			page,
			await createTextFile( testInfo, interrupted, size )
		);
		const running = uniqueFilename( 'running', 'txt' );
		const filePath = await createTextFile( testInfo, running, size );

		// Hold the second chunk back, so the upload keeps running.
		let release = () => {};
		const released = new Promise< void >( ( resolve ) => {
			release = resolve;
		} );
		let chunks = 0;
		await page.route( TUS_UPLOAD_URL, async ( route ) => {
			if ( 'PATCH' === route.request().method() && 2 === ++chunks ) {
				await released;
			}
			await route.fallback();
		} );
		await ( await gotoMediaNew( page ) ).setInputFiles( filePath );
		await expect.poll( () => chunks ).toBe( 2 );
		await expect(
			page.locator( '#media-items .media-item .percent' )
		).toHaveText( `${ Math.round( ( TUS_CHUNK_SIZE / size ) * 100 ) }%` );

		const otherTab = await context.newPage();
		await gotoMediaNew( otherTab );
		const items = otherTab
			.getByRole( 'region', { name: 'Pending uploads' } )
			.getByRole( 'listitem' );
		await expect( items ).toHaveCount( 1 );
		await expect( items ).toContainText( interrupted );

		release();
		await waitForMediaNewUpload( page, running );
	} );
} );
