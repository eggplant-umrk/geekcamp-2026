import type { SavedPraise } from "@next-commit/shared";
import { useEffect, useState } from "react";
import { praiseCopyText } from "@/lib/notebook";

const COPIED_MS = 2000;

/** 「文をコピー」ボタン。ほめ言葉と根拠をまとめてコピーし、結果を短く出す。 */
export function CopyButton({
  saved,
  className,
  messageClassName,
}: {
  saved: SavedPraise;
  className: string;
  messageClassName: string;
}) {
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), COPIED_MS);
    return () => clearTimeout(timer);
  }, [message]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(praiseCopyText(saved));
      setMessage("コピーしました");
    } catch {
      setMessage("コピーできませんでした");
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={copy}>
        文をコピー
      </button>
      <span aria-live="polite" className={messageClassName}>
        {message}
      </span>
    </>
  );
}
