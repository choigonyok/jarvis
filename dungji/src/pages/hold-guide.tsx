// 도구 줄 ⓘ 의 안내 판: 꾸미기는 방을 꾹 눌러 연다(src/room/hold.tsx). 길게 누를 수 없는 손(키보드·화면 읽기)도
// 꾸밀 수 있게 `지금 꾸미기` 단추를 둔다. 도구 줄 옆에 붙어 뜨고, 바깥을 누르거나 Esc·닫기 단추로 닫는다.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { HoldHint } from "../room/hold";
import { Icon } from "../ui/icons";

/** anchor: ⓘ 단추. onClose(back) - back 이면 초점을 ⓘ 로 돌린다(Esc·닫기 단추). */
export function HoldGuide({ anchor, onDecorate, onClose }: { anchor: HTMLElement | null; onDecorate: () => void; onClose: (back: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);

  // 도구 줄 옆에 편다: 줄이 화면 오른쪽(폰)이면 줄의 왼쪽으로, 왼쪽(패드부터)이면 오른쪽으로. 위 끝은 ⓘ 칸에 맞추고 화면 안에 둔다.
  useLayoutEffect(() => {
    const rail = anchor?.closest(".rail")?.getBoundingClientRect();
    const btn = anchor?.getBoundingClientRect();
    if (!rail || !btn) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const toLeft = rail.left + rail.width / 2 > W / 2;
    const width = Math.min(300, (toLeft ? rail.left : W - rail.right) - 10 - 12);
    const h = ref.current?.offsetHeight ?? 0;
    const top = Math.max(12, Math.min(H - h - 12, btn.top - 4));
    setPlace(toLeft ? { right: W - rail.left + 10, top, width, transformOrigin: "right top" } : { left: rail.right + 10, top, width, transformOrigin: "left top" });
  }, [anchor]);

  // 처음 한 번 판에 초점을 둔다(화면 읽기가 제목부터 읽고, Tab 으로 단추에 간다). 방이 다시 그려져도 초점을 다시 가져오지 않는다.
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      close.current(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current(true);
    };
    const resize = () => close.current(false);
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", resize);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-labelledby="hold-guide-title"
      tabIndex={-1}
      className="hold-guide fixed z-40 rounded-[22px] border border-edge-soft bg-popover p-4 pt-3 shadow-[var(--shadow-float)] outline-none"
      style={place ?? { visibility: "hidden", top: 0, left: 0, width: 300 }}
    >
      <div className="flex items-center gap-3">
        <HoldHint />
        <p id="hold-guide-title" className="min-w-0 flex-1 text-title font-semibold">
          꾹 눌러 꾸미기
        </p>
        <button type="button" className="focus-ring -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-dim" aria-label="안내 닫기" onClick={() => onClose(true)}>
          <Icon name="x" className="size-[18px]" />
        </button>
      </div>
      <p className="mt-2 text-ui text-dim">방 안 아무 곳이나 꾹 누르고 있으면 고리가 차오르고, 다 차면 꾸미기가 열려요.</p>
      <p className="mt-1.5 text-ui text-dim">물건을 꾹 누르면 그 물건을 들어 올려 바로 옮겨요.</p>
      <button type="button" className="btn btn-approve mt-4 h-11 w-full text-ui" onClick={onDecorate}>
        지금 꾸미기
      </button>
    </div>,
    document.body,
  );
}
