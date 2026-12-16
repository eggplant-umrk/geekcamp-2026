import { type ReactNode, useEffect } from "react";
import { LogoutLink } from "./LogoutLink";
import { Particles } from "./Particles";

/** 暗い入口・質問・待ち時間の土台。明るい画面の移動リンクは出さない。 */
export function DarkLayout({ children }: { children: ReactNode }) {
  // 画面の端を引っぱっても、生成り色が見えないようにする。
  useEffect(() => {
    document.body.style.backgroundColor = "#0b0b0d";
    return () => {
      document.body.style.backgroundColor = "";
    };
  }, []);

  return (
    <div className="min-h-dvh bg-[#0b0b0d] text-white [color-scheme:dark]">
      <Particles />
      <div className="absolute top-3 right-4 z-10">
        <LogoutLink className="min-h-11 text-white/55 hover:text-white" />
      </div>
      <main className="relative mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-5 py-10">
        {children}
      </main>
    </div>
  );
}

/** 白い細い線で囲んだだけのボタン。 */
export const lineButton =
  "min-h-11 rounded-sm border border-white/70 bg-transparent px-6 py-3 text-sm tracking-widest text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-40";
