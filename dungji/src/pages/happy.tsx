// 캐릭터의 행복도(0~100, migrations/0009_happy.sql): 내 것은 칩 줄의 칩(HappyChip), 상대 것은 상대를 누르면 뜨는 판의
// 한 줄(HappyLine). 누르면 행복도를 이루는 것이 보인다 - 지금은 배고픔 하나(배부름이 줄수록 칸이 차고, 말은 돌봄과 같다).
// 행복도 값은 아직 아무것도 바꾸지 않는다.

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { Member } from "../../shared/api";
import { careWord } from "../../shared/goods";
import { useDismiss } from "../ui/dismiss";
import { Icon } from "../ui/icons";
import { Pips } from "./care";

type Who = Pick<Member, "name" | "happy" | "full">;

/** 행복도를 이루는 것: 지금은 배고픔 한 줄(이름, 다섯 칸 - 배고플수록 찬다, 말) */
function HappyParts({ who }: { who: Who }) {
  return (
    <ul className="care-meters happy-parts">
      <li>
        <span className="care-meter-name">배고픔</span>
        <Pips v={100 - who.full} label={`${who.name}의 배고픔`} />
        <span className="care-meter-word">{careWord("full", who.full)}</span>
      </li>
    </ul>
  );
}

/** 상대를 누른 판의 행복도 줄: 누르면 그 아래에 행복도를 이루는 것이 펼쳐진다 */
export function HappyLine({ who }: { who: Who }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="happy-box">
      <button type="button" className="happy-line focus-ring" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="happy" className="size-[18px]" />
        행복도
        <span className="tnum happy-value">{who.happy}</span>
        <Icon name="down" className="happy-chev size-4" />
      </button>
      {open && <HappyParts who={who} />}
    </div>
  );
}

/** 칩 줄의 내 행복도: 폰·패드는 꽃잎·별 칩처럼 아이콘과 수만(네 칩이 한 줄에 들게), 넓은 화면은 '행복도' 글자도. 누르면 판. */
export function HappyChip({ who }: { who: Who }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={btn} type="button" className="chip focus-ring" title="내 캐릭터 행복도" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="happy" className="size-4" />
        <span className="tnum">
          <span className="sr-only">내 캐릭터 행복도 </span>
          <span className="hidden lg:inline" aria-hidden>
            행복도{" "}
          </span>
          {who.happy}
        </span>
      </button>
      {open && (
        <HappyPanel
          who={who}
          anchor={btn.current}
          onClose={(back) => {
            setOpen(false);
            if (back) btn.current?.focus();
          }}
        />
      )}
    </>
  );
}

/** 칩 아래에 뜨는 작은 판: 행복도와 그것을 이루는 것. 칩 왼쪽 끝에 맞추고 화면 안에 둔다. */
function HappyPanel({ who, anchor, onClose }: { who: Who; anchor: HTMLElement | null; onClose: (back: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    const r = anchor?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(260, window.innerWidth - 24);
    setPlace({ left: Math.max(12, Math.min(window.innerWidth - width - 12, r.left)), top: r.bottom + 8, width });
  }, [anchor]);
  useDismiss(ref, anchor, onClose);
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-labelledby="happy-title"
      tabIndex={-1}
      className="happy-panel fixed z-40 rounded-[22px] border border-edge-soft bg-popover p-4 shadow-[var(--shadow-float)] outline-none"
      style={place ?? { visibility: "hidden", top: 0, left: 0 }}
    >
      <p id="happy-title" className="flex items-center gap-2 text-title font-semibold">
        <Icon name="happy" className="size-[18px]" />
        행복도
        <span className="tnum ml-auto text-[17px] font-extrabold">{who.happy}</span>
      </p>
      <HappyParts who={who} />
    </div>,
    document.body,
  );
}
