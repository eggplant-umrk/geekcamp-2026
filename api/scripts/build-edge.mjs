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
  platform: "node",
  target: "es2022",
  // postgres は Workers 用（cloudflare:sockets）ではなく、node 用（node:net）を使う。
  conditions: ["import", "module", "default"],
  mainFields: ["module", "main"],
  // CommonJS のパッケージの require を、Deno でも動くようにする。
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);',
  },
  plugins: [nodePrefix],
  legalComments: "none",
  metafile: true,
  logLevel: "warning",
});
const bytes = Object.values(result.metafile.outputs).reduce((sum, item) => sum + item.bytes, 0);
console.log(`書いた：${outfile}（${Math.round(bytes / 1024)} KiB）`);
