/** The hashed files a built index.html loads. Their names change whenever their content does. */
export const assetPaths = (html: string) => [
  ...new Set(Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), ([, path]) => path!)),
];
