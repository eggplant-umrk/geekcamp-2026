// 予備の診断の口（Supabase Edge Functions。Deno で動く）。
// 中身は api/src/edge.ts（Cloudflare の Worker と同じ作り）。bundle.mjs は api/ で `pnpm run build:edge` を打って作る。
// 出し方と元に戻し方は docs/deploy-steps.md の「予備の口」。
// @ts-nocheck -- Deno で動くファイル。リポジトリの型の確かめ（tsc）には入れない。
import { edgeEnv, handleEdgeRequest } from "./bundle.mjs";

Deno.serve((request) => handleEdgeRequest(request, edgeEnv((name) => Deno.env.get(name))));
