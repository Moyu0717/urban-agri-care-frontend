import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File, Paths } from 'expo-file-system';
import type { LocalData } from '../../types/models';
import { buildReportHtml, reportPhotoUris, type ReportPhotos } from './html';

/** Shrinks each photo to 640 px and inlines it, so the PDF stays small (about 50 KB a photo). */
async function readPhotos(uris: string[]): Promise<ReportPhotos> {
  const photos: ReportPhotos = {};
  for (const uri of uris) {
    try {
      const context = ImageManipulator.manipulate(uri);
      context.resize({ width: 640 });
      const image = await context.renderAsync();
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
      if (saved.base64) photos[uri] = `data:image/jpeg;base64,${saved.base64}`;
    } catch { /* a missing photo is left out of the report */ }
  }
  return photos;
}

/** Makes the plant's progress report PDF and opens the share sheet (save to Files, WhatsApp, email…). */
export async function exportPlantReport(data: LocalData, plantId: string, plantName: string): Promise<void> {
  const photos = Platform.OS === 'web' ? {} : await readPhotos(reportPhotoUris(data, plantId));
  const html = buildReportHtml(data, plantId, photos);
  if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
  // Expo Go may not read the print output where expo-print writes it (sharing or copying it fails with a missing READ
  // permission), so the PDF comes back as base64 and is written to the app's own cache under a readable name.
  const { base64 } = await Print.printToFileAsync({ html, base64: true });
  if (!base64) throw new Error('The PDF came back empty.');
  const name = `${plantName.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'plant'}-report.pdf`;
  const copy = new File(Paths.cache, name);
  if (copy.exists) copy.delete();
  copy.create();
  copy.write(base64, { encoding: 'base64' });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(copy.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `${plantName} progress report` });
  else await Print.printAsync({ uri: copy.uri });
}
