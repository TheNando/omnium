import { describe, expect, test } from "vite-plus/test";
import { comparePush, type Resources, type Table } from "../src/comparePush.ts";

const text = { key: "text", type: "varchar", size: 64, required: true };
const table = ($id: string, columns: Table["columns"] = [text]): Table => ({
  $id,
  databaseId: "gtc",
  columns,
});
const resources = (...tables: Table[]): Resources => ({
  databases: [{ $id: "gtc" }],
  tables,
  buckets: [],
});

describe("comparePush", () => {
  test("ignores defaults only the server reports", () => {
    const server = resources(table("a", [{ ...text, encrypt: false, status: "available" }]));
    expect(comparePush(resources(table("a")), server)).toEqual({
      dangers: [],
      additions: [],
      changes: [],
    });
  });

  test("reports new tables and columns as additions", () => {
    const config = resources(table("a", [text, { key: "note", type: "text" }]), table("b"));
    expect(comparePush(config, resources(table("a")))).toEqual({
      dangers: [],
      additions: ["Column gtc/a.note", "Table gtc/b"],
      changes: [],
    });
  });

  test("a config with only the new table is dangerous", () => {
    const { dangers } = comparePush(resources(table("new")), resources(table("a"), table("b")));
    expect(dangers).toHaveLength(2);
    expect(dangers[0]).toContain("gtc/a");
  });

  test("a table with the same id in another database does not count", () => {
    const config = resources({ ...table("a"), databaseId: "x" });
    expect(comparePush(config, resources(table("a"))).dangers).toHaveLength(1);
  });

  test("missing or changed columns are dangerous", () => {
    const config = resources(table("a", [{ ...text, size: 32 }]));
    const server = resources(table("a", [text, { key: "old", type: "text" }]));
    const { dangers } = comparePush(config, server);
    expect(dangers).toEqual([
      "Column gtc/a.text differs on the server: size.",
      "Column gtc/a.old is on the server but not in the config.",
    ]);
  });

  test("a database missing from the config is dangerous", () => {
    const server = { ...resources(), databases: [{ $id: "gtc" }, { $id: "rooms" }] };
    expect(comparePush(resources(), server).dangers).toEqual([
      "Database rooms is on the server but not in the config.",
    ]);
  });

  test("a bucket missing from the config is dangerous, and a new one is an addition", () => {
    const config = { ...resources(), buckets: [{ $id: "new" }] };
    const server = { ...resources(), buckets: [{ $id: "photos" }] };
    expect(comparePush(config, server)).toEqual({
      dangers: ["Bucket photos is on the server but not in the config."],
      additions: ["Bucket new"],
      changes: [],
    });
  });

  test("reports index, permission and bucket differences as changes", () => {
    const index = { key: "idx", type: "key", columns: ["text"] };
    const config = {
      ...resources({
        ...table("a"),
        $permissions: ["read(any)"],
        indexes: [
          { ...index, type: "unique" },
          { ...index, key: "new" },
        ],
      }),
      buckets: [{ $id: "photos", maximumFileSize: 2 }],
    };
    const server = {
      ...resources({ ...table("a"), $permissions: [], indexes: [index, { ...index, key: "old" }] }),
      buckets: [{ $id: "photos", maximumFileSize: 1 }],
    };
    expect(comparePush(config, server)).toEqual({
      dangers: [],
      additions: ["Index gtc/a.new"],
      changes: [
        "Bucket photos differs on the server: maximumFileSize.",
        "Index gtc/a.old is on the server but not in the config.",
        "Table gtc/a differs on the server: $permissions.",
        "Index gtc/a.idx differs on the server: type.",
      ],
    });
  });

  test("ignores the order of permissions", () => {
    const config = resources({ ...table("a"), $permissions: ["read(any)", "create(users)"] });
    const server = resources({ ...table("a"), $permissions: ["create(users)", "read(any)"] });
    expect(comparePush(config, server).changes).toEqual([]);
  });
});
