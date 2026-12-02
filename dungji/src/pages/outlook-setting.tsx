// 설정의 '창밖 풍경' 칸(shared/outlook.ts): 지금 시각의 풍경 그림을 보며 하나를 고른다. 저장하면 방의 모든 창문에 보인다.

import { useMemo, type ReactNode } from "react";
import { OUTLOOKS, type Outlook } from "../../shared/outlook";
import { phaseOf } from "../lib/time";
import { SKY } from "../room/Room";
import { ViewArt } from "../room/views";

export function OutlookField({ value, onChange }: { value: Outlook | null; onChange: (v: Outlook | null) => void }) {
  const phase = useMemo(() => phaseOf(new Date()), []);
  const tile = (key: Outlook, name: string, floor: string, art: ReactNode) => {
    const on = value === key;
    return (
      <button
        key={key}
        type="button"
        role="radio"
        aria-checked={on}
        aria-label={`${name}, ${floor}`}
        onClick={() => onChange(key)}
        className={`flex min-w-0 flex-col items-stretch gap-1 rounded-xl p-1 text-left ${on ? "bg-glass-raised ring-2 ring-foreground" : "bg-glass"}`}
      >
        <span className="block aspect-[4/3] overflow-hidden rounded-lg" aria-hidden="true">
          {art}
        </span>
        <span className="block px-1 pb-0.5">
          <span className={`block truncate text-ui ${on ? "font-semibold" : ""}`}>{name}</span>
          <span className="block truncate text-aside text-dim">{floor}</span>
        </span>
      </button>
    );
  };
  return (
    <fieldset>
      <legend className="mb-1.5 block text-ui font-semibold">창밖 풍경</legend>
      <div role="radiogroup" aria-label="창밖 풍경">
        <div className="grid grid-cols-3 gap-2">
          {OUTLOOKS.map((o) => tile(o.key, o.name, o.high ? "높은 층" : "낮은 층", <ViewArt kind={o.key} phase={phase} id={`pick-${o.key}`} />))}
        </div>
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          onClick={() => onChange(null)}
          className={`mt-2 flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-ui ${value === null ? "bg-glass-raised font-semibold ring-2 ring-foreground" : "bg-glass"}`}
        >
          <span className="size-5 shrink-0 rounded-md" style={{ background: SKY[phase] }} aria-hidden="true" />
          풍경 없이 하늘만
        </button>
      </div>
      <p className="mt-1.5 text-aside text-dim">방의 모든 창문 밖으로 이 풍경이 보여요. 시각에 따라 새벽·낮·노을·밤으로 바뀌어요.</p>
    </fieldset>
  );
}
