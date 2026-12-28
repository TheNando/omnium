import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  JPEG,
  PNG,
  WEBP,
  concat,
  gpsExif,
  jpegWith,
  pngChunk,
  pngWith,
  riffChunk,
  webp,
  webpWith,
} from "./photoFixtures.ts";

const createFile = vi.fn();
vi.mock("../src/client.ts", () => ({ appwrite: () => ({ storage: { createFile } }) }));

const { PhotoMetadataError, uploadListingImage } = await import("../src/gtc.ts");

const text = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
const file = (bytes: Uint8Array<ArrayBuffer>, name = "Home, 12 Oak St.jpg") =>
  new File([bytes], name, { type: "image/jpeg" });
/** The file handed to Appwrite, and its bytes. */
async function upload(photo: File) {
  expect(await uploadListingImage(photo, "user-1")).toBe("file-1");
  const sent: File = createFile.mock.lastCall![0].file;
  return { sent, bytes: new Uint8Array(await sent.arrayBuffer()) };
}
/** The orientation tag written by the cleanup, big endian: tag, type, count, value. */
const orientationEntry = (value: number) =>
  `\x01\x12\0\x03\0\0\0\x01\0${String.fromCharCode(value)}`;
const GPS_TAG = "\x25\x88";
const HIDDEN = /Spy|GPS|xmp|Photoshop/;

beforeEach(() => {
  createFile.mockReset().mockResolvedValue({ $id: "file-1" });
});

describe("uploadListingImage", () => {
  const formats = [
    { name: "JPEG", base: JPEG, add: jpegWith, sentName: "photo.jpg", type: "image/jpeg" },
    { name: "PNG", base: PNG, add: pngWith, sentName: "photo.png", type: "image/png" },
    { name: "WebP", base: WEBP, add: webpWith, sentName: "photo.webp", type: "image/webp" },
  ];

  test.each(formats)("sends a $name without its location", async ({ add, base, ...expected }) => {
    const original = add(base, 1);
    expect(text(original)).toMatch(HIDDEN);
    expect(text(original)).toContain(GPS_TAG);

    const { sent, bytes } = await upload(file(original));
    expect(text(bytes)).not.toMatch(HIDDEN);
    expect(text(bytes)).not.toContain(GPS_TAG);
    expect(text(bytes)).not.toContain("Exif");
    expect({ name: sent.name, type: sent.type }).toEqual({
      name: expected.sentName,
      type: expected.type,
    });
  });

  test.each(formats)("keeps only the orientation of a turned $name", async ({ add, base }) => {
    const { bytes } = await upload(file(add(base, 6)));
    expect(text(bytes)).not.toMatch(HIDDEN);
    expect(text(bytes)).not.toContain(GPS_TAG);
    expect(text(bytes).split(orientationEntry(6))).toHaveLength(2);
    expect(bytes.length).toBeLessThan(add(base, 6).length);
  });

  test("leaves the image data and color profile as they were", async () => {
    expect((await upload(file(jpegWith(JPEG, 1)))).bytes).toEqual(JPEG);
    expect((await upload(file(pngWith(PNG, 1)))).bytes).toEqual(PNG);
    const { bytes } = await upload(file(webpWith(WEBP, 1)));
    expect(text(bytes)).toContain(text(WEBP.subarray(12)));
    // No longer says there is EXIF or XMP, and the size is right.
    expect(bytes[20]).toBe(0);
    expect(new DataView(bytes.buffer).getUint32(4, true)).toBe(bytes.length - 8);
  });

  test("a rewritten PNG chunk is valid", async () => {
    const { bytes } = await upload(file(pngWith(PNG, 8)));
    const at = text(bytes).indexOf("eXIf");
    const data = bytes.slice(at + 4, at + 4 + 26);
    expect(bytes.slice(at - 4, at + 4 + 26 + 4)).toEqual(pngChunk("eXIf", data));
  });

  test("cleans the frames of an animated WebP", async () => {
    const frame = concat(new Uint8Array(16), WEBP.subarray(12), riffChunk("SPY ", gpsExif(1)));
    const animated = webp(
      riffChunk("VP8X", new Uint8Array([2, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
      riffChunk("ANIM", new Uint8Array(6)),
      riffChunk("ANMF", frame),
    );
    const { bytes } = await upload(file(animated));
    expect(text(bytes)).not.toMatch(HIDDEN);
    expect(text(bytes)).toContain(text(WEBP.subarray(12)));
  });

  test("drops the thumbnail inside a JFIF header", async () => {
    const header = JPEG.slice(2, 20);
    header[3] = 19; // Its length, with the 1x1 thumbnail.
    header.set([1, 1], 16);
    const pixel = new Uint8Array([7, 8, 9]);
    const photo = concat(JPEG.subarray(0, 2), header, pixel, JPEG.subarray(20));
    expect((await upload(file(photo))).bytes).toEqual(JPEG);
  });

  test.each([
    ["something else named .jpg", concat(new TextEncoder().encode("\0\0\0\x18ftypheic GPS"))],
    ["an empty file", new Uint8Array()],
    ["half a JPEG", jpegWith(JPEG, 6).slice(0, 700)],
    ["half a PNG", PNG.slice(0, 100)],
    ["half a WebP", webpWith(WEBP, 6).slice(0, 60)],
    ["a JPEG with junk between its parts", concat(JPEG.subarray(0, 20), new Uint8Array(4), JPEG)],
  ])("refuses %s and uploads nothing", async (_what, bytes) => {
    const failed = uploadListingImage(file(bytes), "user-1");
    await expect(failed).rejects.toBeInstanceOf(PhotoMetadataError);
    await expect(failed).rejects.toThrow("We couldn't remove hidden details, such as location");
    expect(createFile).not.toHaveBeenCalled();
  });

  test("refuses a file that can't be read", async () => {
    const photo = file(JPEG.slice());
    photo.arrayBuffer = () => Promise.reject(new DOMException("Gone", "NotReadableError"));
    await expect(uploadListingImage(photo, "user-1")).rejects.toBeInstanceOf(PhotoMetadataError);
    expect(createFile).not.toHaveBeenCalled();
  });
});
