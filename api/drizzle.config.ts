import { defineConfig } from "drizzle-kit";

// マイグレーションの設定。秘密の値は書かない。
// generate は DB につながずに SQL を作るので、DATABASE_URL は要らない。
// migrate・push・studio を使うときだけ、環境変数 DATABASE_URL（.env）から読む。
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
});
