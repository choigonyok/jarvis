// 캐릭터의 행복도(0~100): 배부름·깨끗함(몸과 방 청결도의 평균)·즐거움의 평균(shared/goods.ts 의 happyOf). 내 것은 칩 줄의 칩
// (HappyChip), 상대 것은 상대를 누른 판의 한 줄(HappyLine). 누르면 행복도를 이루는 것(배부름·깨끗함·즐거움)과 날짜별 평균 그래프
// (HappyGraph - 한 쪽에 이레, 좌우로 넘겨 지난 날들)가 보인다. 서버가 매시간 적어 둔 값의 하루 평균이다(worker/happy.ts).

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { HappyDay, HomeView, Member } from "../../shared/api";
import { careWord, cleanOf, cleanWord, funWord, happyOf } from "../../shared/goods";
import { get } from "../lib/api";
import { useDismiss } from "../ui/dismiss";
import { Icon } from "../ui/icons";
import { Pips } from "./care";

type Who = Pick<Member, "id" | "name" | "full" | "clean" | "mood">;
type Fun = HomeView["fun"];

/** 지금 행복도: 칩·줄의 수와 그것을 이루는 줄이 같은 값을 쓰게 화면에서 다시 셈한다(방을 치우면 바로 오른다) */
export const happyNow = (who: Who, roomClean: number) => happyOf(who.full, who.clean, roomClean, who.mood);

/** 행복도를 이루는 것: 배부름(배가 찰수록 칸이 찬다), 깨끗함(몸과 방 청결도의 평균), 즐거움(TV·음악). 줄마다 이름, 다섯 칸, 말 */
function HappyParts({ who, roomClean, fun }: { who: Who; roomClean: number; fun?: Fun }) {
  const clean = cleanOf(who.clean, roomClean);
  return (
    <ul className="care-meters happy-parts">
      <li>
        <span className="care-meter-name">배부름</span>
        <Pips v={who.full} label={`${who.name}의 배부름`} />
        <span className="care-meter-word">{careWord("full", who.full)}</span>
      </li>
      <li>
        <span className="care-meter-name">깨끗함</span>
        <Pips v={clean} label={`${who.name}의 깨끗함(몸 ${Math.round(who.clean)}, 방 ${roomClean})`} />
        <span className="care-meter-word">{cleanWord(who.clean, roomClean)}</span>
      </li>
      <li>
        <span className="care-meter-name">즐거움</span>
        <Pips v={who.mood} label={`${who.name}의 즐거움`} />
        <span className="care-meter-word">{funWord(who.mood, fun, Date.now())}</span>
      </li>
    </ul>
  );
}

/** 상대를 누른 판의 행복도 줄: 누르면 그 아래에 행복도를 이루는 것과 날짜별 평균이 펼쳐진다 */
export function HappyLine({ who, roomClean, fun }: { who: Who; roomClean: number; fun?: Fun }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="happy-box">
      <button type="button" className="happy-line focus-ring" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="happy" className="size-[18px]" />
        행복도
        <span className="tnum happy-value">{happyNow(who, roomClean)}</span>
        <Icon name="down" className="happy-chev size-4" />
      </button>
      {open && (
        <div className="happy-more">
          <HappyParts who={who} roomClean={roomClean} fun={fun} />
          <HappyGraph who={who} />
        </div>
      )}
    </div>
  );
}

/** 칩 줄의 내 행복도: 폰·패드는 꽃잎·별 칩처럼 아이콘과 수만, 넓은 화면은 '행복도' 글자도. 누르면 판. */
export function HappyChip({ who, roomClean, fun }: { who: Who; roomClean: number; fun?: Fun }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const happy = happyNow(who, roomClean);
  return (
    <>
      <button ref={btn} type="button" className="chip focus-ring" title="내 캐릭터 행복도" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="happy" className="size-4" />
        <span className="tnum">
          <span className="sr-only">내 캐릭터 행복도 </span>
          <span className="hidden lg:inline" aria-hidden>
            행복도{" "}
          </span>
          {happy}
        </span>
      </button>
      {open && (
        <HappyPanel
          who={who}
          roomClean={roomClean}
          fun={fun}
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

/** 칩 아래에 뜨는 작은 판: 행복도와 그것을 이루는 것, 날짜별 평균. 칩 왼쪽 끝에 맞추고 화면 안에 둔다. */
function HappyPanel({ who, roomClean, fun, anchor, onClose }: { who: Who; roomClean: number; fun?: Fun; anchor: HTMLElement | null; onClose: (back: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    const r = anchor?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(280, window.innerWidth - 24);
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
        <span className="tnum ml-auto text-[17px] font-extrabold">{happyNow(who, roomClean)}</span>
      </p>
      <HappyParts who={who} roomClean={roomClean} fun={fun} />
      <HappyGraph who={who} />
    </div>,
    document.body,
  );
}

// ── 날짜별 평균 그래프 ─────────────────────────────────────────────

/** 한 쪽의 날 수, 한 번에 받아 오는 날 수(네 쪽) */
const WEEK = 7;
const FETCH = 28;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const DAY_MS = 86_400_000;

/** 쪽을 넘기는 움직임(움직임을 줄이는 설정이면 바로) */
const smooth = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** 한국 날짜 day 의 n 일 앞(음수면 뒤) */
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);
const parts = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  return { m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: WEEKDAYS[d.getUTCDay()] };
};
const dateText = (day: string) => {
  const p = parts(day);
  return `${p.m}월 ${p.d}일`;
};

/**
 * 날짜별 평균 행복도: 한 쪽에 이레(오늘로 끝나는 이레, 그 앞 이레 …), 좌우로 넘겨 쪽을 바꾼다(맨 왼쪽 쪽에 닿으면 더 지난 날을
 * 받아 온다). 막대는 잉크색 한 가지, 고른 날만 진하게 하고 그날의 평균을 위에 읽어 준다(처음은 가장 최근에 적은 날).
 * 막대마다 단추라 화면 읽기·키보드로도 날짜와 평균을 듣는다(좌우 화살표로 옆 날, 쪽 넘김 단추도 있다).
 */
function HappyGraph({ who }: { who: Pick<Member, "id" | "name"> }) {
  const [days, setDays] = useState<HappyDay[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const loading = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  /** 앞에 더 붙인 쪽 수: 붙인 뒤 보던 쪽이 그대로 보이게 스크롤을 그만큼 민다 */
  const prepended = useRef(0);
  /** '이전 이레' 단추로 더 지난 날을 받았으면, 붙인 뒤 한 쪽 넘긴다 */
  const stepAfter = useRef(false);

  const load = useCallback(
    async (to?: string) => {
      if (loading.current) return;
      loading.current = true;
      try {
        const r = await get<{ days: HappyDay[] }>(`/members/${encodeURIComponent(who.id)}/happy?days=${FETCH}${to ? `&to=${to}` : ""}`);
        setFailed(false);
        if (to) {
          if (r.days.every((d) => d.avg === null)) setDone(true);
          prepended.current = r.days.length / WEEK;
          setDays((had) => [...r.days, ...(had ?? [])]);
        } else {
          setDays(r.days);
          const last = [...r.days].reverse().find((d) => d.avg !== null);
          setSel(last?.day ?? r.days[r.days.length - 1]?.day ?? null);
        }
      } catch {
        setFailed(true);
      } finally {
        loading.current = false;
      }
    },
    [who.id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const pages: HappyDay[][] = [];
  for (let i = 0; days && i < days.length; i += WEEK) pages.push(days.slice(i, i + WEEK));
  const count = pages.length;

  // 처음에는 오늘이 든 맨 오른쪽 쪽, 지난 날을 앞에 붙인 뒤에는 보던 쪽 그대로
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !count) return;
    if (prepended.current) {
      el.scrollLeft += prepended.current * el.clientWidth;
      prepended.current = 0;
      if (stepAfter.current) {
        stepAfter.current = false;
        el.scrollBy({ left: -el.clientWidth, behavior: smooth() });
      }
    } else if (el.scrollLeft === 0 && count > 1 && page === 0) el.scrollLeft = el.scrollWidth;
  }, [count, page]);

  const onScroll = () => {
    const el = box.current;
    if (!el || !days) return;
    const idx = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
    setPage(count - 1 - idx);
    // 고른 날이 넘긴 쪽에 없으면 그 쪽에서 가장 최근에 적은 날을 고른다(위의 한 줄이 보이는 막대를 말하게)
    const week = pages[idx];
    if (week && !week.some((d) => d.day === sel)) setSel(([...week].reverse().find((d) => d.avg !== null) ?? week[week.length - 1]).day);
    if (idx === 0 && !done && !loading.current) void load(shift(days[0].day, 1));
  };
  const turn = (dir: -1 | 1) => {
    const el = box.current;
    if (!el || !days) return;
    // 맨 왼쪽 쪽에서 더 앞으로: 지난 날을 받아 붙인 뒤에 넘긴다
    if (dir < 0 && page === count - 1) {
      if (done) return;
      stepAfter.current = true;
      void load(shift(days[0].day, 1));
      return;
    }
    el.scrollBy({ left: dir * el.clientWidth, behavior: smooth() });
  };

  if (failed && !days) return <p className="happy-graph-note">날짜별 평균을 불러오지 못했어요.</p>;
  if (!days) return <div className="happy-graph is-loading" aria-hidden />;
  const shown = pages[count - 1 - page] ?? pages[count - 1];
  const picked = days.find((d) => d.day === sel) ?? null;
  const today = days[days.length - 1]?.day;
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, day: string) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = shift(day, e.key === "ArrowLeft" ? 1 : -1);
    const btn = box.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`);
    if (!btn) return;
    btn.focus();
    btn.scrollIntoView({ block: "nearest", inline: "nearest" });
    setSel(next);
  };

  return (
    <section className="happy-graph" aria-label={`${who.name}의 날짜별 평균 행복도`}>
      <div className="happy-graph-head">
        <button type="button" className="happy-turn focus-ring" aria-label="이전 이레" disabled={page === count - 1 && done} onClick={() => turn(-1)}>
          <Icon name="back" className="size-4" />
        </button>
        <p className="happy-range tnum" aria-live="polite">
          {shown ? `${dateText(shown[0].day)} – ${dateText(shown[shown.length - 1].day)}` : ""}
        </p>
        <button type="button" className="happy-turn focus-ring" aria-label="다음 이레" disabled={page === 0} onClick={() => turn(1)}>
          <Icon name="forward" className="size-4" />
        </button>
      </div>
      <p className="happy-readout">
        {picked ? (
          <>
            {dateText(picked.day)} {parts(picked.day).w}요일{picked.day === today ? "(오늘, 지금까지)" : ""}
            <b className="tnum">{picked.avg === null ? "기록 없음" : `평균 ${Math.round(picked.avg)}`}</b>
          </>
        ) : (
          " "
        )}
      </p>
      <div ref={box} className="happy-pages" onScroll={onScroll}>
        {pages.map((week) => (
          <ol key={week[0].day} className="happy-week">
            {week.map((d) => {
              const p = parts(d.day);
              const on = d.day === sel;
              return (
                <li key={d.day}>
                  <button
                    type="button"
                    data-day={d.day}
                    className={`happy-bar focus-ring${on ? " is-on" : ""}${d.avg === null ? " is-empty" : ""}`}
                    aria-pressed={on}
                    aria-label={`${p.m}월 ${p.d}일 ${p.w}요일 ${d.avg === null ? "기록 없음" : `평균 행복도 ${Math.round(d.avg)}`}`}
                    onClick={() => setSel(d.day)}
                    onPointerEnter={(e) => e.pointerType === "mouse" && setSel(d.day)}
                    onKeyDown={(e) => onKey(e, d.day)}
                  >
                    <span className="happy-bar-track">{d.avg !== null && <span className="happy-bar-fill" style={{ height: `${Math.max(3, d.avg)}%` }} />}</span>
                    <span className="happy-bar-day" aria-hidden>
                      {d.day === today ? "오늘" : p.w}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        ))}
      </div>
    </section>
  );
}
