import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** class の名前をつなげる（shadcn/ui の部品が使う）。 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
