import { Hono } from "hono";

// Hono API の入り口。機能（取り込み・AI の呼び出し）はまだ作っていない。
// データの形は shared/ の Zod を使う。
const app = new Hono();

export default app;
