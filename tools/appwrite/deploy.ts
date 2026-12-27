/**
 * Deploys the built functions, then the sites, and checks that each new version is live.
 * Never touches tables, buckets, teams or function variables. Build first: `vp run -r build`.
 * Normally run by .github/workflows/deploy.yml.
 *
 *   vpx tools/appwrite/deploy.ts all
 *   vpx tools/appwrite/deploy.ts rooms-cleanup   # one function or site, by id
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { assetPaths } from "./src/assetPaths.ts";
import { list, readConfig, root, run } from "./src/cli.ts";

/** Where each site is served, to check that visitors get the new build. */
const SITE_URLS: Record<string, string> = { "game-trades-club": "https://gametrades.club" };

type Deployed = { $id: string; live: boolean; deploymentId: string };
type Target = { kind: "function" | "site"; id: string; path: string };

const [wanted, ...rest] = process.argv.slice(2);
if (!wanted || rest.length > 0) throw new Error('Pass "all" or one function or site id.');

const config = readConfig();
// Functions first: a new site may call actions that only the new functions have.
const targets: Target[] = [
  ...config.functions.map(({ $id, path }) => ({ kind: "function" as const, id: $id, path })),
  ...config.sites.map(({ $id, path }) => ({ kind: "site" as const, id: $id, path })),
].filter(({ id }) => wanted === "all" || id === wanted);
if (targets.length === 0) throw new Error(`"${wanted}" is not in appwrite.config.json.`);

for (const { id, path } of targets)
  if (!existsSync(join(root, path))) throw new Error(`${id} is not built: ${path} is missing.`);

const find = ({ kind, id }: Target) =>
  list<Deployed>([`${kind}s`, "list"], `${kind}s`).find(({ $id }) => $id === id);

async function checkServed(url: string, path: string) {
  const assets = assetPaths(readFileSync(join(root, path, "index.html"), "utf8"));
  if (assets.length === 0) throw new Error(`${path}/index.html loads no assets.`);
  let problem = "";
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt > 0) await sleep(3000);
    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      const html = await response.text();
      if (response.ok && assets.every((asset) => html.includes(asset))) return;
      problem = response.ok ? "it still serves an older build" : `status ${response.status}`;
    } catch (error) {
      problem = String(error);
    }
  }
  throw new Error(`${url} does not serve the new build: ${problem}.`);
}

for (const target of targets) {
  const { kind, id, path } = target;
  console.log(`\n== ${kind} ${id}`);
  const before = find(target)?.deploymentId;
  run(["push", kind, `--${kind}-id`, id, "--activate", "--force"]);

  // The CLI can finish without an error when a deployment didn't go live, so ask the server.
  const after = find(target);
  if (!after?.live || !after.deploymentId || after.deploymentId === before)
    throw new Error(`The new deployment of ${id} is not live.`);

  const url = kind === "site" ? SITE_URLS[id] : undefined;
  if (url) await checkServed(url, path);
  console.log(`${id} is live (deployment ${after.deploymentId}).`);
}
