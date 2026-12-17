import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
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
  .filter((value) => is(value, PgTable))
  .map((table) => getTableConfig(table as PgTable).name)
  .sort();

describe("表の RLS と権限", () => {
  it("schema の表は 7 つ", () => {
    expect(tableNames).toEqual([
      "ai_usage",
      "diagnoses",
      "diagnosis_attempts",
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
    // 0003 と 0004 の両方の REVOKE を合わせて見る。
    const revoke = [...allSql.matchAll(/REVOKE ALL ON TABLE ([^\n]+) FROM %I/g)]
      .map((match) => match[1])
      .join(" ");
    for (const name of tableNames) expect(revoke).toContain(`"${name}"`);
    expect(allSql).toContain("ARRAY['anon', 'authenticated']");
  });

  it("policy は作らない（anon と authenticated は 1 行も見えない）", () => {
    expect(allSql).not.toMatch(/CREATE POLICY/i);
  });
});
