import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * class の名前をつなげる（shadcn/ui の部品が使う）。
 * 部品は import { cn } from "cn" と書くが、"cn" はこのファイルを指す（vite.config.ts と tsconfig.json の別名）。
 * npm の cn というパッケージは入れていない。
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
