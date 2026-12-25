import { describe, expect, test } from "vite-plus/test";
import { comparePush, type Resources, type Table } from "../src/comparePush.ts";

const text = { key: "text", type: "varchar", size: 64, required: true };
const table = ($id: string, columns: Table["columns"] = [text]): Table => ({
  $id,
  databaseId: "gtc",
  columns,
});
const resources = (...tables: Table[]): Resources => ({ databases: [{ $id: "gtc" }], tables });

describe("comparePush", () => {
  test("ignores defaults only the server reports", () => {
    const server = resources(table("a", [{ ...text, encrypt: false, status: "available" }]));
    expect(comparePush(resources(table("a")), server)).toEqual({ dangers: [], additions: [] });
  });

  test("reports new tables and columns as additions", () => {
    const config = resources(table("a", [text, { key: "note", type: "text" }]), table("b"));
    expect(comparePush(config, resources(table("a")))).toEqual({
      dangers: [],
      additions: ["Column gtc/a.note", "Table gtc/b"],
    });
  });

  test("a config with only the new table is dangerous", () => {
    const { dangers } = comparePush(resources(table("new")), resources(table("a"), table("b")));
    expect(dangers).toHaveLength(2);
    expect(dangers[0]).toContain("gtc/a");
  });

  test("a table with the same id in another database does not count", () => {
    const config = { databases: [{ $id: "gtc" }], tables: [{ ...table("a"), databaseId: "x" }] };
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
    const server = { databases: [{ $id: "gtc" }, { $id: "rooms" }], tables: [] };
    expect(comparePush(resources(), server).dangers).toEqual([
      "Database rooms is on the server but not in the config.",
    ]);
  });
});
