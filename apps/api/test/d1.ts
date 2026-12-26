// The few parts of D1 the collector uses, over Node's built-in SQLite.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

export function testDb(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  const dir = fileURLToPath(import.meta.url).replace(/test[/\\][^/\\]+$/, "migrations/");
  for (const file of readdirSync(dir).map(String).sort()) sqlite.exec(String(readFileSync(dir + file, "utf8")));
  const statement = (sql: string, values: unknown[] = []): any => {
    // D1 binds ?1 by position; node:sqlite wants those as named parameters.
    const run = (method: "all" | "get" | "run") => {
      const prepared = sqlite.prepare(sql);
      const numbered = /\?\d/.test(sql);
      const args = numbered ? [Object.fromEntries(values.map((v, i) => [`?${i + 1}`, v]))] : values;
      return (prepared[method] as (...a: unknown[]) => unknown)(...(args as never[]));
    };
    return {
      bind: (...next: unknown[]) => statement(sql, next),
      all: async () => ({ results: (run("all") as object[]).map((r) => ({ ...r })) }),
      first: async () => { const row = run("get"); return row ? { ...(row as object) } : null; },
      run: async () => run("run"),
    };
  };
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (list: { all(): Promise<unknown> }[]) => Promise.all(list.map((s) => s.all())),
  } as unknown as D1Database;
}
