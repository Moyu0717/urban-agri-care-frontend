import { File as ExpoFile } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Re-encodes any picked or captured photo (JPEG, PNG, WebP, HEIC, AVIF) as a JPEG at most 1024px wide and returns its bytes.
 * On Android (Expo Go) the first load of a just-picked photo often fails with "Loading bitmap failed" while the
 * preview is loading the same file; the same call works a moment later, so it is tried up to three times.
 */
export async function readPhotoAsJpeg(uri: string): Promise<Uint8Array> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt) await wait(400 * attempt);
    try {
      const context = ImageManipulator.manipulate(uri);
      context.resize({ width: 1024 });
      const image = await context.renderAsync();
      const jpeg = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
      return new ExpoFile(jpeg.uri).bytes();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
