import { type CSSProperties, useState, useSyncExternalStore } from "react";
import { apiMode } from "@/api/mode";
import {
  decideLoginAction,
  isSignedIn,
  loginFailed,
  sessionExpired,
  startButtonLabel,
  startGithubLogin,
  tokenStore,
} from "@/auth";
import { lineButton } from "@/components/DarkLayout";

/**
 * 判子の印。新しい絵は作らず、ヘッダーと同じ横長のロゴ（logo-horizontal-paper.svg）の、印の部分だけを切り出して見せる。
 * --s が印の一辺。大きな文字（min(13vw, 5rem)）の高さの 1.5 倍にする。
 * ロゴの座標（634.58×132.12）で、印は x 10〜117・y 14〜118 の 104 の幅に入る。その幅が --s になるように広げて、左上をずらす。
 */
const stampStyle = {
  "--s": "min(19.5vw, 7.5rem)",
  width: "calc(var(--s) * 1.03)",
  height: "var(--s)",
  backgroundImage: "url(/logo-horizontal-paper.svg)",
  backgroundRepeat: "no-repeat",
  backgroundSize: "calc(var(--s) * 6.102) calc(var(--s) * 1.2704)",
  backgroundPosition: "calc(var(--s) * -0.0962) calc(var(--s) * -0.1346)",
} as CSSProperties;

/** はじめの画面（暗い入口）。本物のモード（api）では GitHub ログインへ進む。見本では質問へ進むだけ。 */
export function StartPage() {
  const [error, setError] = useState<string | null>(null);
  // ログインの状態が変わったら（401 で捨てたときなど）、表示を取り直す。
  const signedIn = useSyncExternalStore(tokenStore.subscribe, isSignedIn);

  async function onLogin() {
    if (decideLoginAction(apiMode, isSignedIn()) === "questions") {
      window.location.hash = "#/questions";
      return;
    }
    try {
      await startGithubLogin();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ログインできませんでした。");
    }
  }

  return (
    <section className="flex flex-col items-center gap-10 text-center">
      <div className="flex flex-col items-center gap-5">
        {/* 飾り。読み上げは下の見出し（nobishiro）にまかせる。 */}
        <div aria-hidden="true" data-testid="start-stamp" style={stampStyle} />
        <h1 className="text-[min(13vw,5rem)] leading-none font-black tracking-tight [text-shadow:0_0_24px_rgb(255_255_255/0.55)]">
          nobishiro
        </h1>
      </div>
      <p className="text-xs leading-loose tracking-[0.3em] text-white/55">
        GitHub の活動から、
        <br />
        ほめる点と、次にやることを見つけます。
      </p>
      <button type="button" className={lineButton} onClick={onLogin}>
        {startButtonLabel(apiMode, signedIn)}
      </button>
      {apiMode === "api" ? (
        <p role="status" className="text-xs text-white/40">
          {error ??
            (loginFailed()
              ? "ログインできませんでした。もう一度ためしてください。"
              : sessionExpired()
                ? "ログインが切れました。もう一度ログインしてください。"
                : "")}
        </p>
      ) : apiMode === "demo" ? (
        <p className="text-xs text-white/40">見本のデータで動きます</p>
      ) : null}
    </section>
  );
}
