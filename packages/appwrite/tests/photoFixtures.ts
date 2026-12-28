/** Puts the kinds of metadata cameras and phones write into real image files. */

const ascii = (value: string) => Uint8Array.from(value, (char) => char.charCodeAt(0));
const fromBase64 = (value: string) => ascii(atob(value));

/** A 16x8 JPEG with a color profile, as saved by Chrome. */
export const JPEG = fromBase64(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAIABADASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAQG/8QAFxABAAMAAAAAAAAAAAAAAAAAABRjov/EABUBAQEAAAAAAAAAAAAAAAAAAAEG/8QAHhEAAQMEAwAAAAAAAAAAAAAAEQADBAECE8EhMXH/2gAMAwEAAhEDEQA/AMzOr0jBZRobEY4rQe+a7Q/LekDLUjzS/9k=",
);
/** A 16x8 PNG, as saved by Chrome. */
export const PNG = fromBase64(
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAYAAADwdn+XAAAALUlEQVR4AcyPsQkAAAzC0v7/s/1Ahy4KTgExK5BrwFqeKRgYhGsyLFBIFxM/AAAA//8hGdN3AAAABklEQVQDAFN8J/EiTir5AAAAAElFTkSuQmCC",
);
/** A 1x1 WebP. */
export const WEBP = fromBase64("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==");

export function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  return joined;
}

/** EXIF data with a camera name, an orientation, and GPS coordinates in Austin. */
export function gpsExif(orientation: number): Uint8Array {
  const bytes = new Uint8Array(180);
  const view = new DataView(bytes.buffer);
  const entry = (at: number, tag: number, type: number, count: number) => {
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
  };
  const degrees = (at: number, values: number[]) =>
    values.forEach((value, i) => {
      view.setUint32(at + i * 8, value, true);
      view.setUint32(at + i * 8 + 4, 1, true);
    });
  bytes.set(ascii("II*\0"));
  view.setUint32(4, 8, true);
  view.setUint16(8, 3, true);
  entry(10, 0x010f, 2, 10); // Make
  view.setUint32(18, 104, true);
  entry(22, 0x0112, 3, 1); // Orientation
  view.setUint16(30, orientation, true);
  entry(34, 0x8825, 4, 1); // Where the GPS data is
  view.setUint32(42, 50, true);
  view.setUint16(50, 4, true);
  entry(52, 1, 2, 2); // GPSLatitudeRef
  bytes.set(ascii("N\0"), 60);
  entry(64, 2, 5, 3); // GPSLatitude
  view.setUint32(72, 114, true);
  entry(76, 3, 2, 2); // GPSLongitudeRef
  bytes.set(ascii("W\0"), 84);
  entry(88, 4, 5, 3); // GPSLongitude
  view.setUint32(96, 138, true);
  bytes.set(ascii("SpyCamera\0"), 104);
  degrees(114, [30, 16, 2]);
  degrees(138, [97, 44, 35]);
  return bytes;
}

const XMP = ascii('<x:xmpmeta exif:GPSLatitude="30,16.03N"/>');

function jpegSegment(marker: number, data: Uint8Array): Uint8Array {
  const length = data.length + 2;
  return concat(new Uint8Array([0xff, marker, length >> 8, length & 255]), data);
}

export const jpegWith = (base: Uint8Array, orientation: number) =>
  concat(
    base.subarray(0, 2),
    jpegSegment(0xe1, concat(ascii("Exif\0\0"), gpsExif(orientation))),
    jpegSegment(0xe1, concat(ascii("http://ns.adobe.com/xap/1.0/\0"), XMP)),
    jpegSegment(0xe2, ascii("MPF\0SpyIndex")),
    jpegSegment(0xed, ascii("Photoshop 3.0\0SpyCity")),
    jpegSegment(0xfe, ascii("SpyComment")),
    base.subarray(2),
    // A second picture after the first, with its own coordinates.
    base.subarray(0, 2),
    jpegSegment(0xe1, concat(ascii("Exif\0\0"), gpsExif(1))),
    base.subarray(2),
  );

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = concat(new Uint8Array(4), ascii(type), data, new Uint8Array(4));
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  view.setUint32(chunk.length - 4, crc32(chunk.subarray(4, chunk.length - 4)));
  return chunk;
}

/** The signature and IHDR, which has to come first. */
const PNG_START = 33;
export const pngWith = (base: Uint8Array, orientation: number) =>
  concat(
    base.subarray(0, PNG_START),
    pngChunk("eXIf", gpsExif(orientation)),
    pngChunk("iTXt", concat(ascii("XML:com.adobe.xmp\0\0\0\0\0"), XMP)),
    pngChunk("tEXt", ascii("Comment\0SpyComment")),
    pngChunk("tIME", new Uint8Array(7)),
    base.subarray(PNG_START),
    ascii("SpyTrailer"),
  );

export function riffChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = concat(ascii(type), new Uint8Array(4), data, new Uint8Array(data.length % 2));
  new DataView(chunk.buffer).setUint32(4, data.length, true);
  return chunk;
}

export function webp(...chunks: Uint8Array[]) {
  const file = concat(ascii("RIFF\0\0\0\0WEBP"), ...chunks);
  new DataView(file.buffer).setUint32(4, file.length - 8, true);
  return file;
}

/** `base` is a simple 1x1 WebP. Metadata needs the extended kind, which starts with VP8X. */
export const webpWith = (base: Uint8Array, orientation: number) =>
  concat(
    webp(
      // The flags say it has EXIF and XMP. The size is stored minus one.
      riffChunk("VP8X", new Uint8Array([0x08 | 0x04, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
      base.subarray(12),
      riffChunk("EXIF", gpsExif(orientation)),
      riffChunk("XMP ", XMP),
      riffChunk("SPY ", ascii("SpyChunk")),
    ),
    ascii("SpyTrailer"),
  );
