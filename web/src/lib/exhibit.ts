// 話せるネタ帳の「展示」の計算と、選んだ表示の覚え方。

export type NotebookView = "exhibit" | "list";

export const VIEW_KEY = "nobishiro.notebookView";

/** 覚えた表示を読む。覚えていない・読めないときは展示。 */
export function readView(storage: Pick<Storage, "getItem"> | null): NotebookView {
  try {
    return storage?.getItem(VIEW_KEY) === "list" ? "list" : "exhibit";
  } catch {
    return "exhibit";
  }
}

/** 選んだ表示を覚える。覚えられなくても、画面はそのまま使える。 */
export function writeView(storage: Pick<Storage, "setItem"> | null, view: NotebookView): void {
  try {
    storage?.setItem(VIEW_KEY, view);
  } catch {
    // 保存が使えないブラウザでは、次も展示から始まる。
  }
}

/** 番号を、0 から「数 - 1」の中に収める。 */
export function clampIndex(index: number, count: number): number {
  return Math.min(Math.max(index, 0), Math.max(count - 1, 0));
}

/** 作品の中心の位置のうち、見えている場所の中心にいちばん近いものの番号。 */
export function nearestIndex(centers: number[], center: number): number {
  let best = 0;
  for (let i = 1; i < centers.length; i += 1) {
    if (Math.abs((centers[i] ?? 0) - center) < Math.abs((centers[best] ?? 0) - center)) best = i;
  }
  return best;
}
