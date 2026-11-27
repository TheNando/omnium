import { Client, TablesDB } from "node-appwrite";
import { validateRanksCsvHeader } from "./ranks.ts";
import { loadGameRanks, resyncListings } from "./load.ts";

type Context = {
  req: { headers: Record<string, string | undefined> };
  res: { json: (body: unknown, status?: number) => unknown };
  log: (message: string) => void;
  error: (message: string) => void;
};

/**
 * Runs weekly (see appwrite.config.json): downloads the BoardGameGeek ranks CSV from
 * BOARDGAMES_RANKS_CSV_URL, upserts every game, then refreshes listing copies.
 */
export default async ({ req, res, log, error }: Context) => {
  const apiKey = req.headers["x-appwrite-key"];
  const endpoint = process.env["GTC_API_ENDPOINT"] ?? process.env["APPWRITE_FUNCTION_API_ENDPOINT"];
  const projectId = process.env["APPWRITE_FUNCTION_PROJECT_ID"];
  const csvUrl = process.env["BOARDGAMES_RANKS_CSV_URL"];
  if (!apiKey || !endpoint || !projectId) {
    error("Missing API key, endpoint or project id. Check the function's scopes.");
    return res.json({ ok: false }, 500);
  }
  if (!csvUrl) {
    error("BOARDGAMES_RANKS_CSV_URL is required.");
    return res.json({ ok: false }, 500);
  }
  try {
    const response = await fetch(csvUrl);
    if (!response.ok) {
      throw new Error(`Failed to download ranks CSV: ${response.status} ${response.statusText}`);
    }
    const csvText = await response.text();
    validateRanksCsvHeader(csvText);
    const db = new TablesDB(
      new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey),
    );
    const total = await loadGameRanks(db, csvText, log);
    const listings = await resyncListings(db);
    log(`Loaded ${total} games; refreshed ${listings} listing(s).`);
    return res.json({ ok: true, total, listings });
  } catch (cause) {
    error(String(cause));
    return res.json({ ok: false }, 500);
  }
};
