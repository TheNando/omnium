/**
 * Read-only check to run before `appwrite push tables`: fails when the push could delete data.
 * Uses your Appwrite CLI login.
 *
 *   vpx tools/appwrite/check-push.ts
 *   vpx tools/appwrite/check-push.ts --require-in-sync   # also fails on any other difference
 */
import { list, readConfig } from "./src/cli.ts";
import { comparePush, type Bucket, type Table } from "./src/comparePush.ts";

const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg !== "--require-in-sync");
if (unknown.length > 0) throw new Error(`Unknown option: ${unknown.join(" ")}`);
const requireInSync = args.includes("--require-in-sync");

const config = readConfig();
const databases = list<{ $id: string }>(["tables-db", "list"], "databases");
const tables = databases.flatMap(({ $id }) =>
  list<Table>(["tables-db", "list-tables", "--database-id", $id], "tables"),
);
const buckets = list<Bucket>(["storage", "list-buckets"], "buckets");
const { dangers, additions, changes } = comparePush(
  { databases: config.tablesDB, tables: config.tables, buckets: config.buckets },
  { databases, tables, buckets },
);

console.log(additions.length > 0 ? `Would add:\n  ${additions.join("\n  ")}` : "Nothing to add.");
if (changes.length > 0) console.log(`\nWould change:\n  ${changes.join("\n  ")}`);

if (dangers.length > 0) {
  console.error(`\nDo not push. This could delete data:\n  ${dangers.join("\n  ")}`);
  process.exitCode = 1;
} else if (requireInSync && additions.length + changes.length > 0) {
  console.error("\nThe server does not match appwrite.config.json. Apply the changes above first.");
  process.exitCode = 1;
} else {
  console.log("\nSafe to push: no data on the server is missing from the config or different.");
}
