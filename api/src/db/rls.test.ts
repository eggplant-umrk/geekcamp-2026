import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "./schema";

// public の表は Supabase の Data API からも見える場所にある。
// どの表にも RLS を付け、anon と authenticated の権限を外していることを、マイグレーションの SQL で確かめる。
// 表を足したときに付け忘れると、このテストが落ちる。

const drizzleDir = join(__dirname, "..", "..", "drizzle");
const allSql = readdirSync(drizzleDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(join(drizzleDir, name), "utf8"))
  .join("\n");

const tableNames = Object.values(schema)
  .filter((value): value is PgTable => {
    try {
      getTableConfig(value as PgTable);
      return true;
    } catch {
      return false;
    }
  })
  .map((table) => getTableConfig(table).name)
  .sort();

describe("表の RLS と権限", () => {
  it("schema の表は 6 つ", () => {
    expect(tableNames).toEqual([
      "ai_usage",
      "diagnoses",
      "diagnosis_requests",
      "events",
      "ingest_runs",
      "saved_praises",
    ]);
  });

  it("どの表にも、マイグレーションで RLS を付けている", () => {
    for (const name of tableNames) {
      expect(allSql).toContain(`ALTER TABLE "${name}" ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it("どの表からも、anon と authenticated の権限を外している", () => {
    const revoke = /REVOKE ALL ON TABLE ([^\n]+) FROM %I/.exec(allSql)?.[1] ?? "";
    for (const name of tableNames) expect(revoke).toContain(`"${name}"`);
    expect(allSql).toContain("ARRAY['anon', 'authenticated']");
  });

  it("policy は作らない（anon と authenticated は 1 行も見えない）", () => {
    expect(allSql).not.toMatch(/CREATE POLICY/i);
  });
});
