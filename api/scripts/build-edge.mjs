// 予備の診断の口（Supabase Edge Functions）に出す 1 つのファイルを作る。
// api/src/edge.ts と、使うパッケージ（hono・zod・drizzle・postgres・Anthropic の SDK など）を 1 つにまとめ、
// supabase/functions/nobishiro-fallback/bundle.mjs に書く（このファイルは commit しない。.gitignore）。
// 新しいパッケージは入れず、wrangler が持っている esbuild を使う。
// 使い方（api/ の中で）：pnpm run build:edge
import { builtinModules, createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("wrangler/package.json"))("esbuild");

/** Deno は node の組み込みを "node:" つきでしか読めないので、つけて外に出す。 */
const builtins = new Set(builtinModules.map((name) => name.replace(/^node:/, "")));
const nodePrefix = {
  name: "node-prefix",
  setup(build) {
    build.onResolve({ filter: /^[a-z_]+(\/[a-z_]+)?$|^node:/ }, (args) => {
      const name = args.path.replace(/^node:/, "");
      if (!builtins.has(name)) return undefined;
      return { path: `node:${name}`, external: true };
    });
  },
};

const outfile = resolve(here, "../../supabase/functions/nobishiro-fallback/bundle.mjs");
const result = await esbuild.build({
  entryPoints: [resolve(here, "../src/edge.ts")],
  outfile,
  bundle: true,
  format: "esm",
  // platform を "node" にすると、esbuild が "node" の分かれ道を自分で足し、Anthropic の SDK が Node 用の部品
  // （node:worker_threads・node:child_process を読む）を選ぶ。Supabase Edge Functions では Worker 系が使えず、
  // 起動の時点で落ちた（2026/12/17）。"neutral" にして、SDK はどこでも動く部品（neutral）を選ぶようにする。
  platform: "neutral",
  target: "es2022",
  // postgres は "import"（node:net を使う src/）を選ぶ。Workers 用（"workerd"、cloudflare:sockets）は選ばない。
  // "module" は入れない（SDK の Node 用の部品を選んでしまうため）。
  conditions: ["import", "default"],
  mainFields: ["module", "main"],
  // 頭に入れるもの（まとめたファイルの中で、いちばん先に動く）。
  // - CommonJS のパッケージの require を、Deno でも動くようにする。
  // - postgres（src/）は Node の全体の名前（Buffer・process・setImmediate・clearImmediate・global）をそのまま使う。
  //   Supabase Edge Functions にはこれが無く、起動の時点で「Buffer is not defined」で落ちた（2026/12/17）。
  //   node: の部品から読み、無いときだけ全体に置く。
  banner: {
    js: [
      'import { createRequire as __createRequire } from "node:module";',
      'import { Buffer as __Buffer } from "node:buffer";',
      'import __process from "node:process";',
      'import { clearImmediate as __clearImmediate, setImmediate as __setImmediate } from "node:timers";',
      "const require = __createRequire(import.meta.url);",
      "globalThis.Buffer ??= __Buffer;",
      "globalThis.process ??= __process;",
      "globalThis.setImmediate ??= __setImmediate;",
      "globalThis.clearImmediate ??= __clearImmediate;",
      "globalThis.global ??= globalThis;",
    ].join("\n"),
  },
  plugins: [nodePrefix],
  legalComments: "none",
  metafile: true,
  logLevel: "warning",
});
const bytes = Object.values(result.metafile.outputs).reduce((sum, item) => sum + item.bytes, 0);
console.log(`書いた：${outfile}（${Math.round(bytes / 1024)} KiB）`);
