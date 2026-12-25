/**
 * Tests for the Block Editor TUS integration.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

// Mock tus-client module
vi.mock( '../../src/tus-client', async ( importOriginal ) => ( {
	...( await importOriginal() ),
	upload: vi.fn(),
	getInterruptedUploads: vi.fn( async () => [] ),
} ) );

vi.mock( '@wordpress/data', () => ( {
	dispatch: vi.fn( () => ( {
		createWarningNotice: vi.fn(),
		createInfoNotice: vi.fn(),
	} ) ),
} ) );

vi.mock( '@wordpress/notices', () => ( {
	store: 'core/notices',
} ) );

vi.mock( '@wordpress/i18n', () => ( {
	__: ( text ) => text,
	sprintf: ( format, ...args ) => {
		let result = format;
		let argIndex = 0;
		args.forEach( ( arg, index ) => {
			result = result.replace(
				new RegExp( `%${ index + 1 }\\$s`, 'g' ),
				String( arg )
			);
		} );
		result = result.replace( /%[ds]/g, () => String( args[ argIndex++ ] ) );
		return result.replace( /%%/g, '%' );
	},
	_n: ( single, plural, count ) => ( count === 1 ? single : plural ),
} ) );

describe( 'pending uploads notice', () => {
	it( 'dispatches info notice when pending uploads exist', async () => {
		vi.resetModules();
		const data = await import( '@wordpress/data' );
		const tusClient = await import( '../../src/tus-client' );
		const mockCreateInfoNotice = vi.fn();
		data.dispatch.mockReturnValue( {
			createWarningNotice: vi.fn(),
			createInfoNotice: mockCreateInfoNotice,
		} );

		tusClient.getInterruptedUploads.mockResolvedValue( [
			{ key: 'k1', filename: 'test.txt', size: 1024 },
		] );

		await import( '../../src/block-editor' );

		expect( mockCreateInfoNotice ).toHaveBeenCalledWith(
			expect.stringContaining( '1' ),
			expect.objectContaining( {
				id: 'uploads-unleashed-pending',
				isDismissible: true,
				type: 'snackbar',
			} )
		);
	} );

	it( 'does not dispatch notice when no pending uploads', async () => {
		vi.resetModules();
		const data = await import( '@wordpress/data' );
		const tusClient = await import( '../../src/tus-client' );
		const mockCreateInfoNotice = vi.fn();
		data.dispatch.mockReturnValue( {
			createWarningNotice: vi.fn(),
			createInfoNotice: mockCreateInfoNotice,
		} );

		tusClient.getInterruptedUploads.mockResolvedValue( [] );

		await import( '../../src/block-editor' );

		expect( mockCreateInfoNotice ).not.toHaveBeenCalled();
	} );
} );

describe( 'resuming in the editor', () => {
	const pending = {
		key: 'k1',
		uploadUrl: '/wp-json/wp/v2/media/abc',
		filename: 'video.mp4',
		size: 4,
		lastModified: 1234567890,
	};
	const original = () =>
		new File( [ 'data' ], 'video.mp4', { lastModified: 1234567890 } );
	const flush = () => new Promise( ( resolve ) => setTimeout( resolve, 0 ) );
	let notices;
	let tusClient;
	let input;

	/**
	 * Loads the module with one pending upload, then clicks the notice action and picks a file.
	 *
	 * @param {File|null}                    file         The file the user picks.
	 * @param {(uploadMock: Object) => void} [mockUpload] Sets up the upload mock.
	 */
	async function resumeWith( file, mockUpload = () => {} ) {
		vi.resetModules();
		const data = await import( '@wordpress/data' );
		tusClient = await import( '../../src/tus-client' );
		notices = {
			createInfoNotice: vi.fn(),
			createSuccessNotice: vi.fn(),
			createWarningNotice: vi.fn(),
			createErrorNotice: vi.fn(),
		};
		data.dispatch.mockReturnValue( notices );
		tusClient.getInterruptedUploads.mockResolvedValue( [ pending ] );
		tusClient.upload.mockReset();
		mockUpload( tusClient.upload );

		const createElement = document.createElement.bind( document );
		vi.spyOn( document, 'createElement' ).mockImplementation( ( tag ) => {
			const element = createElement( tag );
			if ( 'input' === tag ) {
				input = element;
				element.click = () => {
					Object.defineProperty( element, 'files', {
						value: file ? [ file ] : [],
					} );
					element.dispatchEvent( new Event( 'change' ) );
				};
			}
			return element;
		} );

		await import( '../../src/block-editor' );

		const [ , options ] = notices.createInfoNotice.mock.calls[ 0 ];
		options.actions[ 0 ].onClick();
		await flush();
	}

	afterEach( () => {
		vi.restoreAllMocks();
	} );

	it( 'offers to resume without leaving the editor', async () => {
		await resumeWith( null );

		const [ , options ] = notices.createInfoNotice.mock.calls[ 0 ];
		expect( options.actions[ 0 ].url ).toBeUndefined();
		expect( input.type ).toBe( 'file' );
		expect( tusClient.upload ).not.toHaveBeenCalled();
	} );

	it( 'resumes the upload of the original file and confirms it', async () => {
		const file = original();

		await resumeWith( file, ( uploadMock ) =>
			uploadMock.mockResolvedValue( { id: 1 } )
		);
		await flush();

		expect( tusClient.upload ).toHaveBeenCalledWith( file, {
			resumeAny: true,
		} );
		expect( notices.createSuccessNotice ).toHaveBeenCalledWith(
			expect.stringContaining( 'video.mp4' ),
			expect.objectContaining( { type: 'snackbar' } )
		);
	} );

	it( 'shows the error when the resumed upload fails', async () => {
		await resumeWith( original(), ( uploadMock ) =>
			uploadMock.mockRejectedValue( new Error( 'Rejected' ) )
		);
		await flush();

		expect( notices.createErrorNotice ).toHaveBeenCalledWith(
			expect.stringContaining( 'Rejected' ),
			expect.objectContaining( { type: 'snackbar' } )
		);
	} );

	it.each( [
		[ 'another file', () => new File( [ 'data' ], 'other.mp4' ) ],
		[
			'a modified file',
			() => new File( [ 'data' ], 'video.mp4', { lastModified: 1 } ),
		],
	] )( 'does not upload %s', async ( label, makeFile ) => {
		await resumeWith( makeFile() );

		expect( tusClient.upload ).not.toHaveBeenCalled();
		expect( notices.createWarningNotice ).toHaveBeenCalledWith(
			expect.stringContaining( 'video.mp4' ),
			expect.objectContaining( { type: 'snackbar' } )
		);
	} );
} );
