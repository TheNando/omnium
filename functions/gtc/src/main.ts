import { ID } from "node-appwrite";
import { gtcActionSchema, type GtcActionResult, type GtcErrorCode } from "@omnium/schemas";
import { runAction } from "./actions.ts";
import { fetchCollection } from "./bgg/collection.ts";
import { fetchGameInfo } from "./bgg/gameInfo.ts";
import { apiEndpoint, createClient, createStore } from "./db.ts";

type Context = {
  req: { headers: Record<string, string | undefined>; bodyJson: unknown };
  res: { json: (body: unknown, status?: number) => unknown };
  error: (message: string) => void;
};

const STATUS: Record<GtcErrorCode, number> = {
  invalid_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  internal: 500,
};

const fail = (error: GtcErrorCode, message: string): GtcActionResult => ({
  ok: false,
  error,
  message,
});

/** Entry point of the `gtc` Function. Every listing, image and conversation write goes through here. */
export default async ({ req, res, error }: Context) => {
  const userId = req.headers["x-appwrite-user-id"];
  const apiKey = req.headers["x-appwrite-key"];
  const endpoint = apiEndpoint();
  const projectId = process.env["APPWRITE_FUNCTION_PROJECT_ID"];

  let result: GtcActionResult;
  const parsed = gtcActionSchema.safeParse(req.bodyJson);
  if (!userId) {
    result = fail("unauthorized", "Sign in first.");
  } else if (!parsed.success) {
    result = fail("invalid_request", parsed.error.issues[0]?.message ?? "Invalid request.");
  } else if (!apiKey || !endpoint || !projectId) {
    error("Missing API key, endpoint or project id. Check the function's scopes.");
    result = fail("internal", "Server is misconfigured.");
  } else {
    try {
      const store = createStore(createClient(endpoint, projectId, apiKey));
      result = await runAction(
        {
          store,
          fetchGameInfo: (gameId) => fetchGameInfo(gameId),
          fetchCollection: (username) => fetchCollection(username),
          newId: () => ID.unique(),
          now: () => new Date(),
          logError: error,
        },
        parsed.data,
        userId,
      );
    } catch (cause) {
      error(`${String(cause)} (endpoint: ${endpoint})`);
      return res.json(fail("internal", "Something went wrong."), 500);
    }
  }
  return res.json(result, result.ok ? 200 : STATUS[result.error]);
};
