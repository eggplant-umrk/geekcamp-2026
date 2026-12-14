import { useEffect, useState } from "react";
import { clearCurtain, isCurtainPending } from "@/lib/curtain";

/** 待ち時間から移ってきたときだけ、暗い幕を薄くして下の画面を出す。赤の演出（z-50）より下。 */
export function Curtain() {
  const [visible, setVisible] = useState(
    () => isCurtainPending() && !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    clearCurtain();
  }, []);

  if (!visible) return null;
  return (
    <div
      aria-hidden="true"
      onAnimationEnd={() => setVisible(false)}
      className="animate-out fade-out fill-mode-forwards pointer-events-none fixed inset-0 z-40 bg-[#0b0b0d] duration-700"
    />
  );
}
