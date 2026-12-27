import { expect, test } from "vite-plus/test";
import { assetPaths } from "../src/assetPaths.ts";

test("finds the hashed assets and nothing else", () => {
  const html = `<link rel="icon" href="/favicon.ico"><script src="/assets/index-a1.js"></script>
    <link rel="stylesheet" href="/assets/index-b2.css"><a href="https://x.test/assets/c.js">x</a>`;
  expect(assetPaths(html)).toEqual(["/assets/index-a1.js", "/assets/index-b2.css"]);
});
