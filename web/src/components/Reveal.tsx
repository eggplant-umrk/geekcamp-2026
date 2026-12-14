import { type ReactNode, useEffect, useRef, useState } from "react";

/** 画面に入ったら、1 度だけ現れる（IntersectionObserver と CSS の .reveal）。入った後は元に戻さない。 */
export function Reveal({
  as: Tag = "div",
  className,
  children,
}: {
  as?: "div" | "li";
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // 観察の仕組みが無い環境では、最初から見せる（読めなくならないように）。
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag ref={ref as never} data-shown={shown} className={`reveal ${className ?? ""}`.trim()}>
      {children}
    </Tag>
  );
}
