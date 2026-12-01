/**
 * The backup, compressed.
 *
 * Jose keeps each backup in a Drive folder so a cloud session can work against
 * his real data, and the Drive connector it reads with downloads nothing over
 * 10 MB (2026-12-01: his backup was 31.8 MB). A backup is mostly repeated JSON
 * keys and figures, so gzip takes it to a fraction - the sample backups shrink
 * 20 to 27 times. Saving writes `.json.gz`; restoring reads either shape, so
 * every `.json` already kept still restores.
 *
 * Done with the platform's own `CompressionStream`, which the Android WebView
 * (Chrome 80+), Safari 16.4+ and Node 18+ all have: no library. Where it is
 * missing, `gzipText` answers null and the caller saves plain JSON.
 */

/** The two bytes every gzip file starts with. */
const GZIP_MAGIC = [0x1f, 0x8b] as const;

/** Whether this platform can compress. */
export function canGzip(): boolean {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
}

/** `text` gzipped, or null where the platform cannot compress. */
export async function gzipText(text: string): Promise<Blob | null> {
  if (!canGzip()) return null;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = await new Response(stream).arrayBuffer();
  return new Blob([bytes], { type: 'application/gzip' });
}

/** Whether these bytes are a gzip file, read from its first two bytes. */
export function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === GZIP_MAGIC[0] && bytes[1] === GZIP_MAGIC[1];
}

/**
 * The text of a picked file, gzipped or not. Decided by its bytes, never its
 * name: a file renamed, or a `.gz` that Drive handed back without its
 * extension, still reads.
 */
export async function textOfFile(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isGzip(bytes)) return new TextDecoder().decode(bytes);
  if (!canGzip()) throw new GzipUnsupported();
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** This platform cannot open a compressed file; the screen says it in words. */
export class GzipUnsupported extends Error {
  constructor() {
    super('gzip unsupported');
    this.name = 'GzipUnsupported';
  }
}
