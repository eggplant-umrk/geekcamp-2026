// 1 つ分の幅は、画面の幅より長ければ切れ目なくつながる。長すぎると、スマホで描く面が大きくなって重くなる。
/** 背景に、大きく薄い「nobishiro」（docs/project-facts.md の表記）をゆっくり横に流す。本文より後ろ。読めなくならない薄さ。 */
function Row({ direction, top }: { direction: "left" | "right"; top: string }) {
  const word = "nobishiro  ";
  return (
    <div className="absolute left-0 w-max whitespace-nowrap" style={{ top }}>
      <div
        className={`${direction === "left" ? "anim-drift-left" : "anim-drift-right"} flex w-max text-[min(26vw,30vh)] font-black leading-none tracking-tighter text-foreground/[0.045]`}
      >
        <span>{word.repeat(2)}</span>
        <span>{word.repeat(2)}</span>
      </div>
    </div>
  );
}

export function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <Row direction="left" top="22%" />
      <Row direction="right" top="62%" />
    </div>
  );
}
