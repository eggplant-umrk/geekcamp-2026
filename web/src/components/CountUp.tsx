import { useEffect, useRef, useState } from "react";

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * 数を 0 から数え上がる。画面に入り、start が true になってから動く
 * （赤い演出が出ている間は待つ）。「視差効果を減らす」が有効なら、数え上がらず最初から最後の数を出す。
 * 読み上げには使わない（aria-hidden）。読み上げ用の文は、使う側が別に置く。
 */
export function CountUp({
  value,
  start,
  prefix = "",
  durationMs = 900,
}: {
  value: number;
  start: boolean;
  prefix?: string;
  durationMs?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [reduced] = useState(reducedMotion);
  const [inView, setInView] = useState(false);
  const [shown, setShown] = useState(reduced ? value : 0);

  useEffect(() => {
    const element = ref.current;
    if (reduced || !element) return;
    // 観察の仕組みが無い環境では、すぐ数え始める。
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setInView(true);
        observer.disconnect();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [reduced]);

  useEffect(() => {
    if (reduced || !start || !inView) return;
    let frame = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - began) / durationMs, 1);
      setShown(Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduced, start, inView, value, durationMs]);

  return (
    <span ref={ref} aria-hidden="true" className="tabular-nums">
      {prefix}
      {shown}
    </span>
  );
}
