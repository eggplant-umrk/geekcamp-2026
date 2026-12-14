import { useEffect } from "react";
import { apiMode } from "@/api/mode";
import { WaitingScreen } from "@/components/WaitingScreen";
import { dropCurtain } from "@/lib/curtain";

/** 待ち時間の見た目を直接開いて確かめる画面（#/waiting）。見本のときだけ。本物の api では質問へ移す。 */
export function WaitingPreviewPage() {
  useEffect(() => {
    if (apiMode === "api") window.location.replace("#/questions");
  }, []);

  if (apiMode === "api") return null;
  return (
    <WaitingScreen
      done
      onComplete={() => {
        dropCurtain();
        window.location.hash = "#/diagnosis";
      }}
    />
  );
}
