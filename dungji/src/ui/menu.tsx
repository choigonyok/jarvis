// '⋯' 단추와 그 아래 뜨는 작은 판: 자주 쓰지 않거나 되돌리기 어려운 일(신고·막기·지우기)을 한 겹 안에 둔다.
// 바깥을 누르거나 Esc 면 닫히고, 열면 첫 항목에 초점이 간다. 화살표 위아래로 항목을 옮긴다.

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./icons";

export interface MenuItem {
  label: string;
  run: () => void;
  /** 빨강(되돌리기 어려운 일) */
  danger?: boolean;
}

export function MoreMenu({ items, label = "더 보기" }: { items: MenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  /** 화면 위쪽 절반에 있으면 아래로, 아래쪽이면 위로 연다(맨 위 머리 줄이나 화면 아래에 가리지 않게) */
  const [down, setDown] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const first = box.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    first?.focus();
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        box.current?.querySelector<HTMLButtonElement>("[aria-haspopup]")?.focus();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const list = [...(box.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
        const at = list.indexOf(document.activeElement as HTMLButtonElement);
        list[(at + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length]?.focus();
        e.preventDefault();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  if (!items.length) return null;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        className="focus-ring grid size-11 place-items-center rounded-lg text-dim"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        onClick={() => {
          const top = box.current?.getBoundingClientRect().top ?? 0;
          setDown(top < window.innerHeight / 2);
          setOpen((v) => !v);
        }}
      >
        <Icon name="dots" className="size-5" />
      </button>
      {open && (
        <div id={id} role="menu" className={`absolute right-0 z-20 min-w-36 overflow-hidden rounded-xl border border-edge bg-popover py-1 shadow-[0_8px_24px_oklch(0_0_0/30%)] ${down ? "top-full mt-1" : "bottom-full mb-1"}`}>
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={`focus-ring flex h-11 w-full items-center px-4 text-left text-ui hover:bg-glass ${it.danger ? "text-reject" : "text-foreground"}`}
              onClick={() => {
                setOpen(false);
                it.run();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
