import { Client, Storage, TablesDB, Teams } from "node-appwrite";
import { rankImportRequestSchema } from "@omnium/schemas";
import { runImport, type RunDeps } from "./run.ts";

type Context = {
  req: { headers: Record<string, string | undefined>; bodyJson?: unknown; bodyText?: string };
  res: { json: (body: unknown, status?: number) => unknown };
  log: (message: string) => void;
  error: (message: string) => void;
};

function readBody(req: Context["req"]): unknown {
  if (req.bodyJson !== undefined) return req.bodyJson;
  try {
    return JSON.parse(req.bodyText ?? "");
  } catch {
    return undefined;
  }
}

/**
 * Executed asynchronously by an admin (`team:admins`) with `{ fileId }` of a BoardGameGeek
 * ranks CSV uploaded to the `gtc-ranks-uploads` bucket. Validates the file, upserts every game,
 * refreshes listing copies, tracks the job in `rankImports`, then deletes the file.
 */
export default async ({ req, res, log, error }: Context) => {
  const apiKey = req.headers["x-appwrite-key"];
  const endpoint = process.env["GTC_API_ENDPOINT"] ?? process.env["APPWRITE_FUNCTION_API_ENDPOINT"];
  const projectId = process.env["APPWRITE_FUNCTION_PROJECT_ID"];
  if (!apiKey || !endpoint || !projectId) {
    error("Missing API key, endpoint or project id. Check the function's scopes.");
    return res.json({ ok: false }, 500);
  }
  const parsed = rankImportRequestSchema.safeParse(readBody(req));
  if (!parsed.success) {
    return res.json({ ok: false, message: "Body must be { fileId }." }, 400);
  }
  const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
  try {
    const result = await runImport(
      {
        db: new TablesDB(client) as unknown as RunDeps["db"],
        storage: new Storage(client),
        teams: new Teams(client),
        log,
      },
      { fileId: parsed.data.fileId, userId: req.headers["x-appwrite-user-id"] || undefined },
    );
    if (!result.body.ok) error(result.body.message);
    return res.json(result.body, result.status);
  } catch (cause) {
    error(String(cause));
    return res.json({ ok: false }, 500);
  }
};
