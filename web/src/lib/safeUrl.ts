/**
 * リンク（href）にしてよい URL だけを返す。http と https だけ。それ以外（javascript: など）や壊れた URL は null。
 * データの形（shared の HttpUrlSchema）でも絞っているが、画面でも二重に確かめる。
 */
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
