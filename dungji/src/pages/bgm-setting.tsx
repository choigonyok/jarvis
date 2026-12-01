// 설정의 '배경 음악' 한 줄(src/lib/bgm.ts): 켜고 끄기와 크기. 고르는 대로 바로 바뀌고 이 기기에만 남는다.
// 콘솔(jarvis) 안에서도 보인다(테마는 콘솔을 따르지만 소리는 이 프레임이 낸다).

import { Music, Volume1, Volume2 } from "lucide-react";
import { setBgmLevel, setBgmOn, useBgmPrefs } from "../lib/bgm";

export function BgmSetting() {
  const { on, level } = useBgmPrefs();
  return (
    <div className="rounded-xl bg-glass p-3">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-well text-dim" aria-hidden="true">
          <Music className="size-[18px]" strokeWidth={1.8} />
        </span>
        <p className="min-w-0 flex-1 text-ui">
          <span className="block font-semibold">배경 음악</span>
          <span className="block text-aside text-dim">블라썸 안에서 잔잔한 재즈가 흘러요. 통화할 때는 멈춰요</span>
        </p>
        <button
          type="button"
          className={`btn ${on ? "btn-pill" : "btn-raised"} min-h-[44px] shrink-0 px-4 text-ui`}
          aria-label={on ? "배경 음악 끄기" : "배경 음악 켜기"}
          onClick={() => setBgmOn(!on)}
        >
          {on ? "끄기" : "켜기"}
        </button>
      </div>
      {on && (
        <div className="mt-1 flex min-h-[44px] items-center gap-2.5 pl-1.5 pr-1 text-dim">
          <Volume1 className="size-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(level * 100)}
            onChange={(e) => setBgmLevel(Number(e.target.value) / 100)}
            aria-label="배경 음악 크기"
            aria-valuetext={`${Math.round(level * 100)}%`}
            className="h-11 min-w-0 flex-1 accent-[var(--foreground)]"
          />
          <Volume2 className="size-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
