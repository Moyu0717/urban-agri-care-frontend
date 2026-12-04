/**
 * Builds a multipart/form-data body with one file field, byte for byte.
 * Used on Android/iOS so the upload does not depend on how expo/fetch converts FormData parts.
 */
export function buildMultipartFile(field: string, bytes: Uint8Array, filename: string, type: string, boundary = createBoundary()): { body: Uint8Array<ArrayBuffer>; contentType: string } {
  const encoder = new TextEncoder();
  const head = encoder.encode(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${field}"; filename="${filename.replace(/["\r\n]/g, '_')}"\r\n` +
    `Content-Type: ${type}\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0);
  body.set(bytes, head.length);
  body.set(tail, head.length + bytes.length);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

function createBoundary(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let boundary = '----UrbanAgriCareBoundary';
  for (let i = 0; i < 16; i++) boundary += chars.charAt(Math.floor(Math.random() * chars.length));
  return boundary;
}
