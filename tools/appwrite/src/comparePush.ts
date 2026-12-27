/** The parts of each definition a push acts on. Extra keys are compared when the config sets them. */
type Keyed = { key: string } & Record<string, unknown>;
export type Column = Keyed;
export type Index = Keyed;
export type Table = {
  $id: string;
  databaseId: string;
  columns: Column[];
  indexes?: Index[];
} & Record<string, unknown>;
export type Bucket = { $id: string } & Record<string, unknown>;
export type Resources = {
  databases: ({ $id: string } & Record<string, unknown>)[];
  tables: Table[];
  buckets: Bucket[];
};

export type PushReport = {
  /** Data the push would delete, or might. Any entry means: don't push. */
  dangers: string[];
  /** Tables, columns, indexes and buckets the push would create. */
  additions: string[];
  /** Other differences, such as permissions and indexes. No rows or files are at stake. */
  changes: string[];
};

/** Permissions are a set, so their order doesn't matter. */
const normalize = (key: string, value: unknown) =>
  key === "$permissions" && Array.isArray(value) ? value.map(String).sort() : (value ?? null);

/** Values are scalars or lists, so their JSON is enough. */
const same = (key: string, a: unknown, b: unknown) =>
  JSON.stringify(normalize(key, a)) === JSON.stringify(normalize(key, b));

/** The server fills in defaults the config leaves out, so only compare what the config sets. */
const changedKeys = (
  wanted: Record<string, unknown>,
  live: Record<string, unknown>,
  skip: string[] = [],
) => Object.keys(wanted).filter((key) => !skip.includes(key) && !same(key, wanted[key], live[key]));

/**
 * What `appwrite push` would do to the server's tables and buckets. The CLI makes the server match
 * the config, so any table or column the config leaves out is deleted along with its rows.
 */
export function comparePush(config: Resources, server: Resources): PushReport {
  const dangers: string[] = [];
  const additions: string[] = [];
  const changes: string[] = [];

  const compareSettings = (
    name: string,
    wanted: Record<string, unknown>,
    live: Record<string, unknown>,
    skip?: string[],
  ) => {
    const changed = changedKeys(wanted, live, skip);
    if (changed.length > 0) changes.push(`${name} differs on the server: ${changed.join(", ")}.`);
  };

  /** Databases and buckets: whole resources matched by id. */
  const compareById = (kind: string, wanted: Bucket[], live: Bucket[]) => {
    for (const { $id } of live)
      if (!wanted.some((item) => item.$id === $id))
        dangers.push(`${kind} ${$id} is on the server but not in the config.`);
    for (const item of wanted) {
      const match = live.find(({ $id }) => $id === item.$id);
      if (match) compareSettings(`${kind} ${item.$id}`, item, match);
      else additions.push(`${kind} ${item.$id}`);
    }
  };
  compareById("Database", config.databases, server.databases);
  compareById("Bucket", config.buckets, server.buckets);

  const find = (tables: Table[], table: Table) =>
    tables.find((t) => t.databaseId === table.databaseId && t.$id === table.$id);

  for (const live of server.tables) {
    const name = `${live.databaseId}/${live.$id}`;
    const local = find(config.tables, live);
    if (!local) {
      dangers.push(`Table ${name} is on the server but not in the config.`);
      continue;
    }
    for (const column of live.columns) {
      const wanted = local.columns.find((c) => c.key === column.key);
      if (!wanted) {
        dangers.push(`Column ${name}.${column.key} is on the server but not in the config.`);
        continue;
      }
      const changed = changedKeys(wanted, column);
      if (changed.length > 0)
        dangers.push(`Column ${name}.${column.key} differs on the server: ${changed.join(", ")}.`);
    }
    for (const { key } of live.indexes ?? [])
      if (!local.indexes?.some((index) => index.key === key))
        changes.push(`Index ${name}.${key} is on the server but not in the config.`);
  }

  for (const table of config.tables) {
    const name = `${table.databaseId}/${table.$id}`;
    const live = find(server.tables, table);
    if (!live) {
      additions.push(`Table ${name}`);
      continue;
    }
    compareSettings(`Table ${name}`, table, live, ["columns", "indexes"]);
    for (const { key } of table.columns)
      if (!live.columns.some((column) => column.key === key))
        additions.push(`Column ${name}.${key}`);
    for (const index of table.indexes ?? []) {
      const match = live.indexes?.find(({ key }) => key === index.key);
      if (match) compareSettings(`Index ${name}.${index.key}`, index, match);
      else additions.push(`Index ${name}.${index.key}`);
    }
  }
  return { dangers, additions, changes };
}
