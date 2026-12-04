/** Native-only (see nativePhoto.native.ts). The web build reads the photo with fetch instead. */
export async function readPhotoAsJpeg(_uri: string): Promise<Uint8Array> {
  throw new Error('readPhotoAsJpeg is only available on Android and iOS.');
}
