import { Button } from "@/components/ui/button";

/** はじめの画面。ボタンは、押しても今は何も起きない（ログインはまだ作っていない）。 */
export function StartPage() {
  return (
    <section className="flex flex-col items-start gap-4">
      <h1 className="text-2xl font-bold">ノビシロ</h1>
      <p>GitHub の活動から、ほめる点と、次にやることを見つけます。</p>
      <Button type="button">GitHub でログイン</Button>
      <p className="text-sm text-muted-foreground">
        （仮の画面です。ボタンは、押しても今は何も起きません）
      </p>
    </section>
  );
}
