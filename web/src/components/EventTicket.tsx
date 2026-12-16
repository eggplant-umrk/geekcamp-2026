import type { Event } from "@next-commit/shared";
import { difficultyLabel, formatEventDate, formatLabel } from "../lib/eventTicket";

const applyClass =
  "flex w-24 shrink-0 items-center justify-center border-l-2 border-dashed border-background bg-foreground p-2 text-center text-sm font-black text-background sm:w-28";

/**
 * おすすめイベントのチケット。左に日時・開き方・難しさ・題名・AI が書いた理由、
 * 右に点線で区切った黒い「申し込む ↗」（url を新しいタブで開く）。
 */
export function EventTicket({
  event,
  reason,
  linkable,
}: {
  event: Event;
  reason: string;
  /** false（見本の url は存在しないサイト）のときは、押せない文字にする。 */
  linkable: boolean;
}) {
  const chips = [formatLabel(event.format), difficultyLabel(event.difficulty)].filter(
    (label): label is string => label !== null,
  );
  return (
    <div className="relative flex border-2 border-foreground bg-white">
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
        <p className="text-lg font-black tracking-widest text-signal-text tabular-nums sm:text-xl">
          {formatEventDate(event.startsAt)}
        </p>
        {chips.length > 0 && (
          <ul className="flex flex-wrap gap-2 text-xs font-bold">
            {chips.map((chip) => (
              <li key={chip} className="rounded-full border border-foreground/50 px-2.5 py-0.5">
                {chip}
              </li>
            ))}
          </ul>
        )}
        <p className="text-base font-black text-balance sm:text-lg">{event.title}</p>
        <p className="text-sm text-muted-foreground">{reason}</p>
      </div>
      {/* 切り取り線。上と下に半円の切れ込みを付ける。 */}
      <span
        aria-hidden="true"
        className="absolute top-0 right-24 size-4 translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-background sm:right-28"
      />
      <span
        aria-hidden="true"
        className="absolute right-24 bottom-0 size-4 translate-x-1/2 translate-y-1/2 rounded-full border-2 border-foreground bg-background sm:right-28"
      />
      {linkable ? (
        <a href={event.url} target="_blank" rel="noopener noreferrer" className={applyClass}>
          申し込む ↗
        </a>
      ) : (
        <span className={`${applyClass} opacity-40`}>申し込む ↗</span>
      )}
    </div>
  );
}
