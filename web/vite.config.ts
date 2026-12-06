import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 出力フォルダは web/dist（Vite の初期値）。Cloudflare Pages の設定は docs/project-facts.md にある。
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // "@/..." は web/src を指す（tsconfig.json の paths と同じ）。
    // "cn" は、npm の cn というパッケージではなく、src/lib/utils.ts を指す。
    // shadcn/ui の CLI が作る部品が import { cn } from "cn" と書くので、書き直さずに使うため。
    alias: { "@": "/src", cn: "/src/lib/utils.ts" },
  },
});
