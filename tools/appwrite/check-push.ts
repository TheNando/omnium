/**
 * Read-only check to run before `appwrite push tables`: fails when the push could delete data.
 * Uses your Appwrite CLI login.
 *
 *   vpx tools/appwrite/check-push.ts
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { comparePush, type Table } from "./src/comparePush.ts";

const PAGE = 100;
const configUrl = new URL("../../appwrite.config.json", import.meta.url);

/** Lists every item, and stops rather than report on a partial list. */
function list<T>(command: string[], key: string): T[] {
  const output = execFileSync("appwrite", [...command, "--limit", String(PAGE), "--raw"], {
    encoding: "utf8",
  });
  const body = JSON.parse(output) as { total: number } & Record<string, T[] | undefined>;
  const items = body[key];
  if (!items || items.length !== body.total)
    throw new Error(
      `Got ${items?.length ?? 0} of ${body.total} from "appwrite ${command.join(" ")}"`,
    );
  return items;
}

const config = JSON.parse(readFileSync(configUrl, "utf8")) as {
  tablesDB: { $id: string }[];
  tables: Table[];
};
const databases = list<{ $id: string }>(["tables-db", "list"], "databases");
const tables = databases.flatMap(({ $id }) =>
  list<Table>(["tables-db", "list-tables", "--database-id", $id], "tables"),
);
const { dangers, additions } = comparePush(
  { databases: config.tablesDB, tables: config.tables },
  { databases, tables },
);

console.log(additions.length > 0 ? `Would add:\n  ${additions.join("\n  ")}` : "Nothing to add.");
if (dangers.length > 0) {
  console.error(`\nDo not push. This could delete data:\n  ${dangers.join("\n  ")}`);
  process.exitCode = 1;
} else {
  console.log("\nSafe to push: nothing on the server is missing from the config or different.");
}
