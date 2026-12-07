import { File as ExpoFile } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Re-encodes any picked or captured photo (JPEG, PNG, WebP, HEIC, AVIF) as a JPEG at most 1024px wide and returns its bytes. */
export async function readPhotoAsJpeg(uri: string): Promise<Uint8Array> {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width: 1024 });
  const image = await context.renderAsync();
  const jpeg = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  return new ExpoFile(jpeg.uri).bytes();
}
