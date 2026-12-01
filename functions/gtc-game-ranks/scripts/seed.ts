/**
 * Local fallback for loading the catalog from a ranks CSV (e.g. the legacy boardgames_ranks.csv):
 * bootstraps an empty project or recovers when Functions are unavailable. The normal path is the
 * admin upload at /admin/ranks. The whole file is validated before any write; this script does
 * not record a `rankImports` row.
 *
 *   APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... vpx scripts/seed.ts <file.csv>
 *
 * The key needs rows.read and rows.write. Never commit it.
 */
import { readFile } from "node:fs/promises";
import { Client, TablesDB } from "node-appwrite";
import { loadGameRanks } from "../src/load.ts";

const [csvPath] = process.argv.slice(2);
const { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY } = process.env;
if (!csvPath || !APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !APPWRITE_API_KEY) {
  console.error(
    "Usage: APPWRITE_ENDPOINT=… APPWRITE_PROJECT_ID=… APPWRITE_API_KEY=… vpx scripts/seed.ts <csv>",
  );
  process.exit(1);
}
const client = new Client()
  .setEndpoint(APPWRITE_ENDPOINT)
  .setProject(APPWRITE_PROJECT_ID)
  .setKey(APPWRITE_API_KEY);
const total = await loadGameRanks(
  new TablesDB(client),
  await readFile(csvPath, "utf8"),
  console.log,
);
console.log(`Seeded ${total} games.`);
