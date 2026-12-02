// 방 안의 사람들과 둥지 살림에 붙은 작은 화면들: 사람을 누르면 뜨는 판(콕 찌르기, 안아 주기, 하이파이브, 손 흔들기),
// 이웃 둥지에서의 하트·꽃, 우리 둥지의 예쁨·방 넓히기·다음 기념일.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { HomeResponse, HomeView } from "../../shared/api";
import { allowance } from "../../shared/beauty";
import { nextRoom } from "../../shared/growth";
import { MEALS } from "../../shared/goods";
import { api, ApiError } from "../lib/api";
import { useToast } from "../lib/toast";
import type { Life } from "../life/useLife";
import { Petals, Icon } from "../ui/icons";
import { mealLine } from "./care";

export interface MenuAction {
  label: string;
  icon: string;
  onClick: () => void;
  /** 가장 앞의 할 일(채운 단추) */
  primary?: boolean;
}

export function ActorMenu({ at, title, detail, actions, wide, onClose }: { at: { x: number; y: number }; title: string; detail?: ReactNode; actions: MenuAction[]; wide?: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (ref.current) setHeight(ref.current.offsetHeight);
  }, [detail, actions.length]);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const scroll = () => onClose();
    // 이 판을 연 누르기가 끝난 다음부터 바깥 누르기를 듣는다
    const t = setTimeout(() => document.addEventListener("pointerdown", away), 0);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll);
    };
  }, [onClose]);
  // 자리를 잡은 뒤(높이를 잰 뒤) 첫 단추로 손을 옮긴다
  const placed = height !== null;
  useEffect(() => {
    if (placed) ref.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, [placed]);
  // 누른 자리 위에(모자라면 아래에, 둘 다 모자라면 화면 안에 들게), 화면 밖으로 나가지 않게
  const width = Math.min(wide ? 272 : 232, window.innerWidth - 24);
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, at.x - width / 2));
  const h = height ?? 0;
  const room = window.innerHeight;
  const top = at.y - 18 - h >= 12 ? at.y - 18 - h : at.y + 18 + h <= room - 12 ? at.y + 18 : Math.max(12, room - 12 - h);
  const style = { left, top, width, maxHeight: room - 24, visibility: height === null ? ("hidden" as const) : undefined };
  return createPortal(
    <div ref={ref} role="dialog" aria-label={title} className="fixed z-40 overflow-y-auto rounded-xl border border-edge-soft bg-popover p-2 shadow-[var(--shadow-float)]" style={style}>
      <div className="px-2 pt-1 pb-2">
        <p className="text-title font-semibold">{title}</p>
        {detail && <div className="mt-0.5 text-aside text-dim">{detail}</div>}
      </div>
      <div className="grid gap-1">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            className={`btn h-11 justify-start gap-2.5 px-3 text-ui ${a.primary ? "btn-approve" : "btn-soft"}`}
            onClick={() => {
              onClose();
              a.onClick();
            }}
          >
            <Icon name={a.icon} className="size-[18px]" />
            {a.label}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}

// ── 이웃 블라썸에서: 하트 주기, 꽃 두고 가기 ──────────────────────────

export function VisitActions({ home, life, me, onHome }: { home: HomeView; life: Life | null; me: string; onHome: (h: HomeView) => void }) {
  const toast = useToast();
  const left = home.traces.some((t) => t.id.startsWith(`${me}-`));
  async function heart() {
    try {
      const r = await api<HomeResponse>("POST", `/homes/${encodeURIComponent(home.slug)}/heart`, {});
      onHome(r.home);
      life?.emote("heart");
      toast.show(`${home.name}에 하트를 줬어요`);
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "하트를 주지 못했어요.");
    }
  }
  async function flower() {
    const at = (life?.mine && life.stage.positionOf(life.mine)) || { x: home.size / 2, y: home.size - 1 };
    try {
      const r = await api<HomeResponse>("POST", `/homes/${encodeURIComponent(home.slug)}/trace`, { x: at.x, y: at.y });
      onHome(r.home);
      toast.show("꽃을 두고 왔어요. 오늘 하루 피어 있어요");
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "꽃을 두지 못했어요.");
    }
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className="btn btn-raised h-auto min-h-14 flex-col gap-0.5 px-1 py-2 text-ui" disabled={home.hearts.mine} onClick={() => void heart()}>
        <Icon name="heart" className="size-[18px]" />
        {home.hearts.mine ? "하트 줬어요" : "하트 주기"}
        <span className="tnum text-aside font-normal text-dim">오늘 받은 하트 {home.hearts.today}</span>
      </button>
      <button type="button" className="btn btn-raised h-auto min-h-14 flex-col gap-0.5 px-1 py-2 text-ui" disabled={left} onClick={() => void flower()}>
        <Icon name="flower" className="size-[18px]" />
        {left ? "꽃을 두고 왔어요" : "꽃 두고 가기"}
      </button>
    </div>
  );
}

// ── 우리 블라썸: 예쁨과 용돈, 방 넓히기, 다음 기념일 ─────────────────────

export function NestPanel({ home, onGrow, onMeals }: { home: HomeView; onGrow: () => void; onMeals?: () => void }) {
  const step = nextRoom(home.size);
  const coins = home.coins ?? 0;
  const meals = home.meals ?? 0;
  const rows: { key: string; icon: string; text: string; sub?: string; progress?: number; action?: { label: string; run: () => void; disabled?: boolean } }[] = [
    { key: "beauty", icon: "sparkle", text: `예쁨 ${home.beauty}점 · 내일 용돈 꽃잎 ${allowance(home.beauty)}개`, sub: "물건 가짓수, 벽 장식, 싱싱한 화분, 다 모은 세트로 올라가요" },
  ];
  // 냉장고: 남은 밥과 도시락, 도시락 사기(꽃잎). 냉장고가 꽉 찼거나 꽃잎이 모자라면 단추가 흐리다.
  const fridge = home.fridge ?? 0;
  if (onMeals)
    rows.push({
      key: "meals",
      icon: "bowl",
      text: mealLine(home),
      sub: !fridge
        ? "방에 냉장고가 있어야 도시락을 넣어 둬요"
        : meals + MEALS.count > fridge
          ? `냉장고가 꽉 찼어요(${fridge}칸)`
          : `끼니를 놓쳤을 때 꺼내 먹어요. ${MEALS.name}은 하나씩 사서 냉장고에 넣어요`,
      action: { label: `${MEALS.price}`, run: onMeals, disabled: !fridge || meals + MEALS.count > fridge || coins < MEALS.price },
    });
  if (step) {
    // 날이 모자라면 언제 넓힐 수 있는지와 남은 날, 날이 찼으면 꽃잎만 보면 된다
    const ready = home.together >= step.days;
    rows.push({
      key: "grow",
      icon: "grow",
      text: `방을 ${step.size}칸으로 넓히기`,
      sub: !home.together
        ? `둘이 함께 살기 시작하고 ${step.days}일째부터 넓힐 수 있어요`
        : ready
          ? coins < step.price
            ? `꽃잎이 ${(step.price - coins).toLocaleString("ko-KR")}개 더 있으면 넓힐 수 있어요`
            : "지금 넓힐 수 있어요"
          : `함께 ${step.days}일째에 넓힐 수 있어요 · 지금 ${home.together}일째`,
      progress: home.together && !ready ? home.together / step.days : undefined,
      action: { label: `${step.price.toLocaleString("ko-KR")}`, run: onGrow, disabled: !ready || coins < step.price },
    });
  }
  else rows.push({ key: "grow", icon: "grow", text: `가장 넓은 방(${home.size}칸)이에요` });
  if (home.anniversary) rows.push({ key: "anniv", icon: "party", text: `오늘은 둘의 ${home.anniversary}이에요`, sub: "우편함에 기념 선물이 와요" });
  else if (home.nextAnniversary) rows.push({ key: "anniv", icon: "party", text: `${home.nextAnniversary.label}까지 ${home.nextAnniversary.inDays}일`, sub: home.nextAnniversary.day.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1년 $2월 $3일") });
  rows.push({ key: "hearts", icon: "heart", text: `오늘 이웃에게 받은 하트 ${home.hearts.today}개` });
  return (
    <div>
      <h2 className="mb-2 text-title font-semibold">우리 블라썸</h2>
      <ul className="divide-y divide-edge-soft overflow-hidden rounded-xl bg-glass">
        {rows.map((r) => (
          <li key={r.key} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
            <Icon name={r.icon} className="size-5 shrink-0 text-dim" />
            <span className="min-w-0 flex-1">
              <span className="block text-body">{r.text}</span>
              {r.sub && <span className="block text-aside text-dim">{r.sub}</span>}
              {r.progress !== undefined && (
                <span className="mt-1.5 block h-1 w-full max-w-48 overflow-hidden rounded-full bg-glass-raised" role="meter" aria-label="넓힐 수 있는 날까지" aria-valuenow={Math.round(r.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <span className="block h-full rounded-full bg-foreground/60" style={{ width: `${Math.max(6, r.progress * 100)}%` }} />
                </span>
              )}
            </span>
            {r.action && (
              <button type="button" onClick={r.action.run} disabled={r.action.disabled} className="btn btn-pill h-11 shrink-0 px-3.5 text-ui">
                <Petals n={Number(r.action.label.replace(/,/g, ""))} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
