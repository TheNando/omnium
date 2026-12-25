/** The parts of a table definition a push acts on. Extra keys are compared when the config sets them. */
export type Column = { key: string } & Record<string, unknown>;
export type Table = { $id: string; databaseId: string; columns: Column[] };
export type Resources = { databases: { $id: string }[]; tables: Table[] };

export type PushReport = {
  /** Data the push would delete, or might. Any entry means: don't push. */
  dangers: string[];
  /** Tables and columns the push would create. */
  additions: string[];
};

/** Values are scalars or lists, so their JSON is enough. */
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * What `appwrite push tables` would do to the server's data. The CLI makes the server match the
 * config, so anything the config leaves out is deleted along with its rows.
 */
export function comparePush(config: Resources, server: Resources): PushReport {
  const dangers: string[] = [];
  const additions: string[] = [];

  for (const { $id } of server.databases)
    if (!config.databases.some((database) => database.$id === $id))
      dangers.push(`Database ${$id} is on the server but not in the config.`);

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
      // The server fills in defaults the config leaves out, so only compare what the config sets.
      const changed = Object.keys(wanted).filter((key) => !same(wanted[key], column[key]));
      if (changed.length > 0)
        dangers.push(`Column ${name}.${column.key} differs on the server: ${changed.join(", ")}.`);
    }
  }

  for (const table of config.tables) {
    const name = `${table.databaseId}/${table.$id}`;
    const live = find(server.tables, table);
    if (!live) {
      additions.push(`Table ${name}`);
      continue;
    }
    for (const { key } of table.columns)
      if (!live.columns.some((column) => column.key === key))
        additions.push(`Column ${name}.${key}`);
  }
  return { dangers, additions };
}
