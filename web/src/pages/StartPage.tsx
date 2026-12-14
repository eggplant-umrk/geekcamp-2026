import { lineButton } from "@/components/DarkLayout";

/** はじめの画面（暗い入口）。ログインがつながるまでは、ボタンは質問の画面へ進むだけ。 */
export function StartPage() {
  return (
    <section className="flex flex-col items-center gap-10 text-center">
      <h1 className="text-[min(13vw,5rem)] leading-none font-black tracking-tight [text-shadow:0_0_24px_rgb(255_255_255/0.55)]">
        nobishiro
      </h1>
      <p className="text-xs leading-loose tracking-[0.3em] text-white/55">
        GitHub の活動から、
        <br />
        ほめる点と、次にやることを見つけます。
      </p>
      <button
        type="button"
        className={lineButton}
        onClick={() => {
          window.location.hash = "#/questions";
        }}
      >
        GitHub でログイン
      </button>
      <p className="text-xs text-white/40">（ログインは準備中です。押すと質問へ進みます）</p>
    </section>
  );
}
