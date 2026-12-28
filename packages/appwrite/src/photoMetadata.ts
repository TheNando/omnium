/**
 * Removes location and other hidden metadata from JPEG, PNG and WebP files, by copying only the
 * parts needed to show the picture. Pixels aren't re-encoded, so quality stays the same and the
 * file never grows. The one EXIF value kept is the orientation, without which phone photos would
 * show sideways.
 */

/** Thrown when a photo can't be cleaned. Its message can be shown to the seller. */
export class PhotoMetadataError extends Error {
  constructor(options?: ErrorOptions) {
    super(
      "We couldn't remove hidden details, such as location, from this photo. Save a new copy as a JPG or PNG, or use a different photo.",
      options,
    );
  }
}

type Bytes = Uint8Array<ArrayBuffer>;

/** A copy of the photo without metadata. The name goes too: it can hold a date or a place. */
export async function stripPhotoMetadata(file: File): Promise<File> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { parts, extension, type } = clean(bytes);
    return new File(parts, `photo.${extension}`, { type });
  } catch (cause) {
    throw new PhotoMetadataError({ cause });
  }
}

/** Goes by the content, since the name and type of a file can be wrong. */
function clean(bytes: Bytes): { parts: Bytes[]; extension: string; type: string } {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    return { parts: cleanJpeg(bytes), extension: "jpg", type: "image/jpeg" };
  }
  if (PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) {
    return { parts: cleanPng(bytes), extension: "png", type: "image/png" };
  }
  if (text(bytes, 0, 4) === "RIFF" && text(bytes, 8, 4) === "WEBP") {
    return { parts: cleanWebp(bytes), extension: "webp", type: "image/webp" };
  }
  throw new Error("Not a JPEG, PNG or WebP file");
}

// ---------------------------------------------------------------- JPEG

/**
 * Keeps the image data and what decides its colors. Comments, EXIF, XMP, IPTC and maker data go,
 * and so does everything after the end of the image, where phones put videos and extra pictures.
 */
function cleanJpeg(bytes: Bytes): Bytes[] {
  const parts = [slice(bytes, 0, 2)];
  let hasOrientation = false;
  let hasScan = false;
  let at = 2;
  for (;;) {
    if (bytes[at] !== 0xff) throw new Error("Expected a JPEG marker");
    // Any number of extra 0xff bytes may come first.
    while (bytes[at + 1] === 0xff) at += 1;
    const marker = bytes[at + 1];
    if (marker === 0xd9) {
      if (!hasScan) throw new Error("JPEG without an image");
      return [...parts, slice(bytes, at, at + 2)];
    }
    // The others have no length, and don't belong here.
    if (marker === undefined || marker < 0xc0 || isRestart(marker) || marker === 0xd8) {
      throw new Error("Unexpected JPEG marker");
    }
    const length = view(bytes).getUint16(at + 2);
    if (length < 2) throw new Error("Bad JPEG segment length");
    const segment = slice(bytes, at, at + 2 + length);
    at += 2 + length;

    if (marker === 0xe1) {
      const orientation = text(segment, 4, 6) === EXIF_HEADER ? readOrientation(segment, 10) : 1;
      if (orientation > 1 && !hasOrientation) {
        hasOrientation = true;
        const exif = orientationExif(orientation);
        // Marker, length (which counts itself), header, value.
        const header = ascii(`\xff\xe1\0${String.fromCharCode(8 + exif.length)}${EXIF_HEADER}`);
        parts.push(header, exif);
      }
    } else if (marker === 0xe0 && text(segment, 4, 5) === "JFIF\0") {
      // Without its thumbnail, which can show more than a cropped photo does.
      const jfif = slice(segment, 0, 18);
      jfif.set([0, 16], 2);
      jfif.set([0, 0], 16);
      parts.push(jfif);
    } else if (keepsJpegSegment(marker, segment)) {
      parts.push(segment);
    }

    if (marker === 0xda) {
      hasScan = true;
      const start = at;
      // Within the image data, 0xff is followed by 0 or a restart marker.
      while (bytes[at] !== 0xff || bytes[at + 1] === 0 || isRestart(bytes[at + 1])) {
        at += 1;
        if (at >= bytes.length) throw new Error("JPEG ends too early");
      }
      parts.push(slice(bytes, start, at));
    }
  }
}

const isRestart = (marker: number | undefined) =>
  marker !== undefined && marker >= 0xd0 && marker <= 0xd7;

function keepsJpegSegment(marker: number, segment: Bytes): boolean {
  // Comments, and the extensions no browser needs.
  if (marker >= 0xf0) return false;
  if (marker < 0xe0) return true;
  if (marker === 0xe2) return text(segment, 4, 12) === "ICC_PROFILE\0";
  // Says how the colors are stored.
  if (marker === 0xee) return text(segment, 4, 5) === "Adobe";
  return false;
}

// ---------------------------------------------------------------- PNG

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** The picture, its colors and its animation. Text, times and unknown chunks aren't here. */
const PNG_CHUNKS = new Set(
  "IHDR PLTE IDAT IEND tRNS gAMA cHRM sRGB iCCP sBIT bKGD pHYs cICP mDCV cLLI acTL fcTL fdAT".split(
    " ",
  ),
);

function cleanPng(bytes: Bytes): Bytes[] {
  const parts = [slice(bytes, 0, 8)];
  let hasImage = false;
  let at = 8;
  for (;;) {
    const length = view(bytes).getUint32(at);
    const type = text(bytes, at + 4, 4);
    const chunk = slice(bytes, at, at + 12 + length);
    at += chunk.length;
    if (type === "IDAT") hasImage = true;
    if (PNG_CHUNKS.has(type)) {
      parts.push(chunk);
    } else if (type === "eXIf") {
      const orientation = readOrientation(slice(chunk, 8, 8 + length), 0);
      if (orientation > 1) parts.push(pngChunk(type, orientationExif(orientation)));
    }
    if (type === "IEND") {
      if (!hasImage) throw new Error("PNG without an image");
      return parts;
    }
  }
}

function pngChunk(type: string, data: Bytes): Bytes {
  const chunk = new Uint8Array(12 + data.length);
  chunk.set(ascii(type), 4);
  chunk.set(data, 8);
  view(chunk).setUint32(0, data.length);
  view(chunk).setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

function crc32(bytes: Bytes): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

// ---------------------------------------------------------------- WebP

const WEBP_CHUNKS = new Set(["VP8X", "VP8 ", "VP8L", "ALPH", "ICCP", "ANIM", "ANMF"]);
const WEBP_FRAME_CHUNKS = new Set(["VP8 ", "VP8L", "ALPH"]);
/** Flags in the first byte of VP8X that say which metadata follows. */
const EXIF_FLAG = 0x08;
const XMP_FLAG = 0x04;

function cleanWebp(bytes: Bytes): Bytes[] {
  const end = 8 + view(bytes).getUint32(4, true);
  const parts: Bytes[] = [];
  let extended: Bytes | undefined;
  let hasImage = false;
  let hasOrientation = false;
  for (const { type, data } of riffChunks(slice(bytes, 12, end))) {
    if (type === "EXIF") {
      // Some programs put the JPEG header in front.
      const orientation = readOrientation(data, text(data, 0, 6) === EXIF_HEADER ? 6 : 0);
      if (orientation > 1 && extended && !hasOrientation) {
        hasOrientation = true;
        parts.push(riffChunk(type, orientationExif(orientation)));
      }
      continue;
    }
    if (!WEBP_CHUNKS.has(type)) continue;
    if (type === "ANMF") {
      // Each frame starts with 16 bytes about its place and time, then has chunks of its own.
      const inner = riffChunks(slice(data, 16, data.length))
        .filter((chunk) => WEBP_FRAME_CHUNKS.has(chunk.type))
        .map((chunk) => riffChunk(chunk.type, chunk.data));
      parts.push(riffChunk(type, join([slice(data, 0, 16), ...inner])));
    } else {
      const chunk = riffChunk(type, data);
      if (type === "VP8X") extended = chunk;
      parts.push(chunk);
    }
    if (type === "VP8 " || type === "VP8L" || type === "ANMF") hasImage = true;
  }
  if (!hasImage) throw new Error("WebP without an image");
  if (extended) {
    extended[8] = (extended[8]! & ~(EXIF_FLAG | XMP_FLAG)) | (hasOrientation ? EXIF_FLAG : 0);
  }
  const header = slice(bytes, 0, 12);
  const size = parts.reduce((total, part) => total + part.length, 4);
  view(header).setUint32(4, size, true);
  return [header, ...parts];
}

function riffChunks(bytes: Bytes): { type: string; data: Bytes }[] {
  const chunks = [];
  let at = 0;
  while (at < bytes.length) {
    const length = view(bytes).getUint32(at + 4, true);
    chunks.push({ type: text(bytes, at, 4), data: slice(bytes, at + 8, at + 8 + length) });
    at += 8 + length + (length % 2);
  }
  return chunks;
}

function riffChunk(type: string, data: Bytes): Bytes {
  const chunk = new Uint8Array(8 + data.length + (data.length % 2));
  chunk.set(ascii(type));
  view(chunk).setUint32(4, data.length, true);
  chunk.set(data, 8);
  return chunk;
}

// ---------------------------------------------------------------- EXIF orientation

const EXIF_HEADER = "Exif\0\0";
const ORIENTATION_TAG = 0x0112;
const SHORT = 3;

/** The orientation in the EXIF data at `start`: 1 (upright) to 8. Unreadable data counts as 1. */
function readOrientation(bytes: Bytes, start: number): number {
  try {
    const exif = view(slice(bytes, start, bytes.length));
    const order = text(bytes, start, 2);
    if (order !== "II" && order !== "MM") return 1;
    const little = order === "II";
    const directory = exif.getUint32(4, little);
    const count = exif.getUint16(directory, little);
    for (let i = 0; i < count; i += 1) {
      const entry = directory + 2 + i * 12;
      if (exif.getUint16(entry, little) !== ORIENTATION_TAG) continue;
      const value = exif.getUint16(entry + 8, little);
      return value >= 1 && value <= 8 ? value : 1;
    }
  } catch {
    // Browsers ignore it as well.
  }
  return 1;
}

/** EXIF data that holds an orientation and nothing else. */
function orientationExif(orientation: number): Bytes {
  const bytes = new Uint8Array(26);
  const exif = view(bytes);
  bytes.set(ascii("MM\0*"));
  exif.setUint32(4, 8);
  exif.setUint16(8, 1);
  exif.setUint16(10, ORIENTATION_TAG);
  exif.setUint16(12, SHORT);
  exif.setUint32(14, 1);
  exif.setUint16(18, orientation);
  return bytes;
}

// ---------------------------------------------------------------- bytes

const view = (bytes: Bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const ascii = (value: string): Bytes => Uint8Array.from(value, (char) => char.charCodeAt(0));
const text = (bytes: Bytes, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

/** A copy of part of a file. Throws when the file ends before `end`. */
function slice(bytes: Bytes, start: number, end: number): Bytes {
  if (start > end || end > bytes.length) throw new Error("The file ends too early");
  return bytes.slice(start, end);
}

function join(parts: Bytes[]): Bytes {
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  return joined;
}
