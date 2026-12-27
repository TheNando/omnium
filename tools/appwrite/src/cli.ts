import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Resources } from "./comparePush.ts";

const PAGE = 100;

export const root = fileURLToPath(new URL("../../../", import.meta.url));

/** The CLI version pinned in the catalog, not whichever one is installed globally. */
const launcher = join(
  dirname(createRequire(import.meta.url).resolve("appwrite-cli/package.json")),
  "run.js",
);

export type Config = {
  tablesDB: Resources["databases"];
  tables: Resources["tables"];
  buckets: Resources["buckets"];
  functions: { $id: string; path: string }[];
  sites: { $id: string; path: string }[];
};

export const readConfig = () =>
  JSON.parse(readFileSync(join(root, "appwrite.config.json"), "utf8")) as Config;

/** Runs the CLI with its output shown. Throws when it fails. */
export function run(command: string[]) {
  execFileSync(process.execPath, [launcher, ...command], { cwd: root, stdio: "inherit" });
}

/** Lists every item, and stops rather than report on a partial list. */
export function list<T>(command: string[], key: string): T[] {
  const output = execFileSync(
    process.execPath,
    [launcher, ...command, "--limit", String(PAGE), "--raw"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const body = JSON.parse(output) as { total: number } & Record<string, T[] | undefined>;
  const items = body[key];
  if (!items || items.length !== body.total)
    throw new Error(
      `Got ${items?.length ?? 0} of ${body.total} from "appwrite ${command.join(" ")}"`,
    );
  return items;
}
