/**
 * QR Code generator using the `qrcode` library.
 * Generates a proper, scannable QR code as a data URL (PNG).
 */
import QRCode from 'qrcode';

export async function generateQRDataUrl(
    data: string,
    width: number = 256,
    margin: number = 2,
): Promise<string> {
    try {
        return await QRCode.toDataURL(data, {
            width,
            margin,
            color: {
                dark: '#000000',
                light: '#ffffff',
            },
            errorCorrectionLevel: 'M',
        });
    } catch (err) {
        console.error('[Clipnova] QR generation failed:', err);
        // Return a 1px transparent fallback
        return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    }
}
