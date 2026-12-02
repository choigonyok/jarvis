// 둥지의 방 한 칸: 벽, 바닥, 물건, 먼지, 밤의 불빛.
// 꾸미기 중에는 물건을 눌러 바로 끌어 옮기고, 꾸미기 밖에서는 물건을 길게 누르면 들어 올려 옮긴다.
// 손가락이 물건을 잡은 동안만 화면이 넘어가지 않고, 빈 곳에서 쓸면 화면이 넘어간다.

import type { ViewKind } from "./views";
import { Fragment, memo, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { itemDef } from "../../shared/catalog";
import type { HomeView, ItemView } from "../../shared/api";
import { MEAL_TABLES } from "../../shared/essentials";
import type { CarePinAct } from "../pages/care";
import { carried, fitsFloor, fitsWall, footprint, hiddenItems, nextTurn, occluded, perchAt, perches, topCells, turnedBase, type Perch, type Placed } from "../../shared/rules";
import { BASES, TOPS, type Rect } from "../../shared/tops";
import { drawDirt, drawItem, drawItemSplit, drawWall, type DrawCtx } from "./art";
import { isOn, toggleOf } from "../../shared/toggles";
import { ActorNode } from "../life/Actor";
import { DRAWN } from "../life/char";
import { occupantBounds, tapShape, type Spot } from "../life/spots";
import { COLORS } from "../../shared/look";
import type { Stage } from "../life/stage";
import { PeddlerStall, PresentBox } from "./extras";
import { actorBox, bodyBox, planGhosts, screenBox, screenHull, touches, type Ghost, type Layer, type Paint, type Pt } from "./ghosts";
import { HOLD_MS, holdSlop } from "./hold";
import { Flat, FLOOR_FRAME, leftWallFrame, proj, pts, RIGHT_WALL_FRAME, roomBox, shade, tapPoint, TW, UH, unproj, WALL_H } from "./iso";
import { asTurn, type Bounds, type Turn } from "./model";
import type { Phase } from "../lib/time";

export interface MoveTo {
  x: number;
  y: number;
  /** 돌린 정도(0~3, src/room/model.tsx) */
  turn: number;
  wall: "left" | "right" | null;
}

interface Props {
  home: HomeView;
  phase: Phase;
  now: Date;
  editing?: boolean;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  onMove?: (item: ItemView, to: MoveTo) => void;
  onDirt?: (id: string) => void;
  /** 꾸미기 밖에서 물건을 눌렀다. at: 누른 곳의 방 좌표(tapPoint - 둘이 쓰는 가구의 누른 쪽 자리), 키보드로 고르면 없다 */
  onItem?: (item: ItemView, at?: { x: number; y: number }) => void;
  /** 꾸미기 밖에서 물건을 길게 눌렀다: 그 물건을 고른 채 꾸미기로(손가락은 계속 그 물건을 끈다) */
  onLift?: (id: string) => void;
  /** 다른 물건과 겹치는 자리에 놓으려 했다(물건은 제자리로) */
  onBlocked?: () => void;
  /** 방금 치운 먼지: 그 자리에 잠깐 퍼지는 효과 */
  poofs?: { key: string; x: number; y: number }[];
  /** 주인에게만: 목마른 화분·배고픈 물고기 표시 */
  showNeeds?: boolean;
  label: string;
  /** 방 안의 사람들(src/life). 없으면 사람 없이 그린다(연대기의 지난 방). */
  stage?: Stage | null;
  /** 사람마다 화면 읽기 이름과 머리 위 이름표 */
  people?: Record<string, { label: string; tag?: string; light?: boolean }>;
  onActor?: (id: string, at: { x: number; y: number }) => void;
  /** 꾸미기 밖에서 빈 바닥(러그 포함)을 눌렀다: 방 좌표 */
  onFloor?: (x: number, y: number) => void;
  /** 우편함 깃발: 새 방명록이나 선물이 와 있다 */
  mailFlag?: boolean;
  /** 이웃이 두고 간 꽃 */
  onTrace?: (id: string) => void;
  /** 바닥의 포장 선물 상자를 눌렀다 */
  onPresent?: (id: string) => void;
  /** 비·눈 오는 날 찾아온 장수(수레)를 눌렀다 */
  onPeddler?: () => void;
  /** 돌봄 아이콘: 그 돌봄을 하는 가구(item) 위에 뜬다 - 식탁 위 밥그릇, 냉장고 위 도시락, 욕조 위 거품, 오래 켜 둔 TV·음악 위 끄기(src/pages/care.tsx) */
  care?: { item: string; act: CarePinAct; label: string }[];
  onCare?: (act: CarePinAct, item: string) => void;
  /** 밤이 아니어도 불을 켠 장면(현관 그림): 스탠드가 켜지고 불빛 나는 물건 둘레에 빛이 번진다. 방은 어두워지지 않는다. */
  lights?: boolean;
  /** 문을 열어 안이 보이게 그리는 물건(냉장고 시트가 떠 있는 동안 그 냉장고) */
  open?: string | null;
  /** 창밖 하늘을 시각의 색 대신 이 칠로(현관 그림의 노을, 문서 안 그라디언트의 url(#…)도 된다) */
  sky?: string;
  /** 창밖 풍경(src/room/views.tsx): 창유리에 하늘 대신 이 풍경을 시각에 맞춰 그린다 */
  view?: ViewKind;
}

/** 돌봄 아이콘의 그림(가운데 0,0, 지름 12쯤): 밥그릇, 거품, 도시락, 끄기 */
const CARE_GLYPH: Record<CarePinAct, ReactNode> = {
  feed: (
    <g>
      <path d="M -5 -0.6 Q -4.4 -5.6 0 -5.6 Q 4.4 -5.6 5 -0.6 Z" fill="#FFFFFF" stroke="#D8CDBF" strokeWidth={0.6} />
      <path d="M -6 -0.6 H 6 A 6 5.4 0 0 1 -6 -0.6 Z" fill="#E9A15A" stroke="#B9763A" strokeWidth={0.7} />
      <path d="M -3.6 1.6 H 3.6" stroke="#F6D3A8" strokeWidth={0.9} strokeLinecap="round" />
    </g>
  ),
  wash: (
    <g fill="#FFFFFF" stroke="#5BA7D8" strokeWidth={0.9}>
      <circle cx={-2.4} cy={1.4} r={3.6} />
      <circle cx={2.7} cy={-1.6} r={2.8} />
      <circle cx={3} cy={3.3} r={1.8} />
      <circle cx={-3.4} cy={0.2} r={0.9} fill="#CFE6F4" stroke="none" />
    </g>
  ),
  // 냉장고의 음식: 뚜껑 덮은 도시락
  fridge: (
    <g>
      <rect x={-6} y={-2.4} width={12} height={7.4} rx={1.6} fill="#FBE3C0" stroke="#C98A4B" strokeWidth={0.7} />
      <rect x={-6.6} y={-5} width={13.2} height={3.2} rx={1.3} fill="#E58A6B" stroke="#B65E43" strokeWidth={0.7} />
      <path d="M -1.2 -5 V 5" stroke="#F6D3A8" strokeWidth={1.1} />
    </g>
  ),
  // 끄기: 전원 표시(위가 열린 고리와 세로 막대) - 너무 오래 켜 둔 TV·음악
  off: (
    <g fill="none" stroke="#C8553D" strokeWidth={1.9} strokeLinecap="round">
      <path d="M -3.4 -3.2 A 5 5 0 1 0 3.4 -3.2" />
      <path d="M 0 -5.6 V -0.4" />
    </g>
  ),
};

const T = 0.18; // 벽 두께
const SLAB = 0.32; // 바닥 두께
const SLOP = 6; // 손가락이 이만큼(px) 움직여야 끌기, 그보다 덜 움직이고 떼면 누르기

/** 누르고 있는 손가락 하나 */
interface Press {
  pointerId: number;
  /** 누른 물건(빈 곳이면 null) */
  id: string | null;
  x0: number;
  y0: number;
  /** 잡은 자리와 물건 자리의 차이(격자 단위): 바닥 [gx, gy], 벽 [벽을 따라] */
  grab: number[];
  /** 움직여서 끄는 중이다 */
  live: boolean;
  /** 꾸미기 밖에서 길게 누르기를 기다리는 중 */
  hold?: ReturnType<typeof setTimeout>;
  /** 길게 눌러 들어 올렸다 */
  lifted: boolean;
  /** 꾸미기 중 겹친 물건 위를 눌렀다: 끌지 않고 떼면 이것(누른 자리의 다음 물건)을 고른다 */
  cycle?: string;
  /** 지금 끌어 놓은 자리 */
  to?: MoveTo;
  valid: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const SKY: Record<Phase, string> = {
  dawn: "#E4DDF3",
  day: "#CFE6EF",
  dusk: "#F1D2C3",
  night: "#232A4A",
};

export const WALLPAPER: Record<string, { base: string; ink: string }> = {
  paper_plain: { base: "#F1F2EE", ink: "#E3E5DF" },
  paper_stripe: { base: "#E8F1EE", ink: "#D2E5DF" },
  paper_dot: { base: "#F6EEEA", ink: "#E8C8BF" },
  paper_check: { base: "#EDF0F5", ink: "#D3DAE7" },
  paper_wood: { base: "#D9BA90", ink: "#C09C70" },
  paper_star: { base: "#2F3A5E", ink: "#F5EBC4" },
};

export const FLOORS: Record<string, { base: string; ink: string }> = {
  floor_wood: { base: "#D3A979", ink: "#B98D5D" },
  floor_tile: { base: "#ECEFEF", ink: "#D0D6D7" },
  floor_carpet: { base: "#A3C7BE", ink: "#8FB8AE" },
  floor_herring: { base: "#C99868", ink: "#AE7E50" },
  floor_grass: { base: "#8DB872", ink: "#74A05A" },
};

interface FloorEntry {
  item: ItemView;
  x: number;
  y: number;
  w: number;
  d: number;
  turn: number;
  /** 바닥에 선 사람(물건이 아니다) */
  actor?: string;
  /** 포장 선물 상자(id) */
  present?: string;
  /** 장수의 수레 */
  peddler?: boolean;
  /** 가구 위에 올린 소품의 자리(shared/rules.ts 의 perchAt) */
  perch?: Perch;
}

/**
 * 물건 그림 하나(바뀐 것이 없으면 다시 만들지 않는다: 사람이 움직일 때 방 전체를 다시 그리지 않게).
 * bare 면 바닥 그림자 없이(가구 위에 올린 소품), covers 는 그 위에 올린 소품들의 받침(가구 모형 좌표, JSON) - 그 아래 작은 장식은 그리지 않는다.
 */
const FloorArt = memo(function FloorArt({ itemKey, turn, ctx, bare, covers }: { itemKey: string; turn: Turn; ctx: DrawCtx; bare?: boolean; covers?: string }) {
  const hide = covers ? hiddenDecor(itemKey, JSON.parse(covers) as Rect[]) : undefined;
  return <>{drawItem(itemKey, ctx, turn, bare || hide ? { shadow: !bare, hide } : undefined)}</>;
});

/** 가구 위 소품의 받침(covers)이 덮은 작은 장식(shared/tops.ts 의 loose)을 이루는 도형: 윗면에 놓인 것만 */
function hiddenDecor(key: string, covers: Rect[]): ((b: Bounds) => boolean) | undefined {
  const top = TOPS[key];
  const meets = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const gone = (top?.loose ?? []).filter((r) => covers.some((c) => meets(r, c)));
  if (!top || !gone.length) return undefined;
  const z = Math.min(...top.cells.map((c) => c.z));
  // 두께 없는 면·선([x, y, x, y'])도 사각형 안쪽에 걸치면 그 장식의 일부다
  return (b) => b[2] >= z - 0.06 && b[5] > z + 0.03 && gone.some((r) => meets(r, [b[0], b[1], b[3], b[4]]));
}

/** 가구 위 소품의 바닥 그림자: 받침(돌린 것, turnedBase) 둘레를 조금 넓힌 사각형을 윗면 안으로 자른 것(방 좌표, 윗면 높이 z) */
function PerchShadow({ perch, area }: { perch: Perch; area: Rect }) {
  const [bw, bd] = [area[2] - area[0], area[3] - area[1]];
  const pad = 0.06;
  const r: Rect = [
    Math.max(perch.at[0] - bw / 2 - pad, perch.rect[0]),
    Math.max(perch.at[1] - bd / 2 - pad, perch.rect[1]),
    Math.min(perch.at[0] + bw / 2 + pad, perch.rect[2]),
    Math.min(perch.at[1] + bd / 2 + pad, perch.rect[3]),
  ];
  if (r[2] <= r[0] || r[3] <= r[1]) return null;
  return <polygon points={pts([[r[0], r[1], perch.z], [r[2], r[1], perch.z], [r[2], r[3], perch.z], [r[0], r[3], perch.z]])} fill="rgba(40,30,20,0.16)" pointerEvents="none" />;
}

/** 같은 내용이면 같은 그리기 사정(ctx)을 돌려준다: FloorArt 가 다시 그리지 않게 */
function useCtxCache() {
  const cache = useRef(new Map<string, { sig: string; ctx: DrawCtx }>());
  return useCallback((key: string, ctx: DrawCtx) => {
    const sig = JSON.stringify([ctx.night, ctx.lit, ctx.sky, ctx.view, ctx.phase, ctx.plant, ctx.tank, ctx.weather, ctx.flag, ctx.photo, ctx.blur, ctx.party, ctx.id, ctx.engrave, ctx.on, ctx.meal, ctx.box]);
    const had = cache.current.get(key);
    if (had && had.sig === sig) return had.ctx;
    cache.current.set(key, { sig, ctx });
    return ctx;
  }, []);
}

const noLayout = () => () => undefined;
/** 바닥에 선 사람의 자리 표(물건이 아니다) */
const NOBODY: ItemView = { id: "", key: "", place: "room", x: 0, y: 0, turn: 0, wall: null };
const emptyLayout: { id: string; x: number; y: number; seat: Spot | null }[] = [];

/** 실루엣의 색: 사람은 옷장에서 고른 몸 색과 그 테두리 색, 동물은 크림 */
function ghostTone(v: { look: { color: string }; pet?: unknown } | null) {
  if (!v || v.pet) return { fill: "#F6ECDF", line: "#B3A089" };
  const c = COLORS[v.look.color] ?? COLORS.color_cream;
  return { fill: c.base, line: c.shade };
}

/** 뒤에 있는 것부터 그리는 순서(서로 가리는 순서). 가구 위에 올린 소품은 그 가구 다음에. */
function depthSort(list: FloorEntry[]) {
  const behind = (a: FloorEntry, b: FloorEntry) =>
    b.perch?.on === a.item.id ||
    (a.x + a.w <= b.x && !(b.y + b.d <= a.y)) ||
    (a.y + a.d <= b.y && !(b.x + b.w <= a.x));
  const out: FloorEntry[] = [];
  const state = new Map<FloorEntry, 0 | 1 | 2>();
  const visit = (n: FloorEntry) => {
    const s = state.get(n);
    if (s === 2) return;
    if (s === 1) return; // 고리(겹친 경우)는 무시
    state.set(n, 1);
    for (const m of list) if (m !== n && behind(m, n)) visit(m);
    state.set(n, 2);
    out.push(n);
  };
  [...list].sort((a, b) => a.x + a.y - (b.x + b.y)).forEach(visit);
  return out;
}

export function Room({ home, phase, now, editing, selected, onSelect, onMove, onDirt, onItem, onLift, onBlocked, poofs = [], showNeeds, label, stage, people = {}, onActor, onFloor, mailFlag, onTrace, onPresent, onPeddler, care = [], onCare, lights, sky, view, open }: Props) {
  const uid = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; to: MoveTo; valid: boolean } | null>(null);
  const press = useRef<Press | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const night = phase === "night";
  const size = home.size;
  const GRID = size;
  const LEFT_WALL_FRAME = leftWallFrame(size);
  const party = Boolean(home.anniversary);
  const lit = night || Boolean(lights);
  const ctxBase: DrawCtx = { id: uid, night, lit, now, sky: sky ?? SKY[phase], weather: home.weather?.sky, party, view, phase };
  const cached = useCtxCache();
  // 사람들의 자리: 앉은 물건이 바뀌거나 반 칸을 넘어갈 때만 방을 다시 그린다(src/life/stage.ts 의 layout)
  const actors = useSyncExternalStore(stage ? stage.subscribeLayout.bind(stage) : noLayout, stage ? stage.layout.bind(stage) : () => emptyLayout);
  const wp = WALLPAPER[home.wallpaper] ?? WALLPAPER.paper_plain;
  const fl = FLOORS[home.floor] ?? FLOORS.floor_wood;

  const room = useMemo(() => home.items.filter((i) => i.place === "room"), [home.items]);
  // 끼니를 차린 식탁(돌봄의 밥그릇과 같은 식탁, src/pages/care.tsx 의 carePlace)과 음식이 오른 접시들(사람마다 하나), 그 가운데 도시락
  const plates = Array.isArray(home.plates) ? home.plates.filter((p) => now.getTime() < p.until) : [];
  const mealTable = plates.length ? MEAL_TABLES.map((k) => room.find((i) => i.key === k)).find(Boolean)?.id : undefined;
  const plateBits = (pick: (p: (typeof plates)[number]) => boolean) => home.members.slice(0, 2).reduce((b, m, k) => b | (plates.some((p) => p.who === m.id && pick(p)) ? 1 << k : 0), 0);
  const mealBits = plateBits(() => true);
  const boxBits = plateBits((p) => p.food.kind === "box");
  const placedList: Placed[] = useMemo(
    () => room.map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.turn, wall: i.wall })),
    [room],
  );
  // 끄는 동안의 방: 끄는 물건은 놓을 자리에, 그 위의 소품은 따라간 자리에(shared/rules.ts 의 carried)
  const shown: Placed[] = useMemo(() => {
    if (!drag) return placedList;
    const item = placedList.find((p) => p.id === drag.id);
    if (!item) return placedList;
    const along = new Map(carried(placedList, item, drag.to).map((c) => [c.id, c]));
    return placedList.map((p) => (p.id === drag.id ? { ...p, ...drag.to } : along.has(p.id) ? { ...p, ...along.get(p.id)! } : p));
  }, [placedList, drag]);
  // 가구 위에 올린 소품들의 자리
  const perched = useMemo(() => perches(shown), [shown]);
  const shownById = useMemo(() => new Map(shown.map((p) => [p.id, p])), [shown]);
  // 가구마다 그 위 소품들의 받침(그 아래 작은 장식은 그리지 않는다): FloorArt 가 같은 글이면 다시 그리지 않게 JSON 으로
  const covers = useMemo(() => {
    const by = new Map<string, Rect[]>();
    for (const p of perched.values()) by.set(p.on, [...(by.get(p.on) ?? []), p.cover]);
    return new Map([...by].map(([id, list]) => [id, JSON.stringify(list.map((r) => r.map((v) => Math.round(v * 100) / 100)))]));
  }, [perched]);

  const position = (i: ItemView): MoveTo => {
    const p = shownById.get(i.id);
    return p ? { x: p.x, y: p.y, turn: p.turn, wall: p.wall } : { x: i.x, y: i.y, turn: i.turn, wall: i.wall };
  };

  const floorItems: FloorEntry[] = [];
  const unders: FloorEntry[] = [];
  const wallItems: ItemView[] = [];
  for (const i of room) {
    const def = itemDef(i.key);
    if (!def) continue;
    if (def.kind === "wall") {
      wallItems.push(i);
      continue;
    }
    const p = position(i);
    const fp = footprint(def, p.turn);
    const perch = perched.get(i.id);
    const entry: FloorEntry = { item: i, x: p.x, y: p.y, w: fp.w, d: fp.d, turn: p.turn, ...(perch ? { perch } : {}) };
    (def.under ? unders : floorItems).push(entry);
  }
  // 앉거나 누운 사람은 그 물건 그림 사이에, 서 있는 사람은 바닥의 그 자리에. 꾸미는 동안은 비켜 있는다(그리지 않는다).
  const seated = new Map<string, { id: string; spot: Spot }[]>();
  const standing: FloorEntry[] = [];
  for (const a of editing ? [] : actors) {
    if (a.seat && room.some((i) => i.id === a.seat!.item)) {
      const list = seated.get(a.seat.item) ?? [];
      list.push({ id: a.id, spot: a.seat });
      seated.set(a.seat.item, list);
    } else standing.push({ item: NOBODY, x: a.x - 0.22, y: a.y - 0.22, w: 0.44, d: 0.44, turn: 0, actor: a.id });
  }
  // 포장 선물 상자와 장수의 수레: 물건·사람과 같이 가리는 순서에 든다(꾸미는 동안은 비켜 있는다).
  const extras: FloorEntry[] = [];
  if (!editing) {
    for (const p of home.presents ?? []) extras.push({ item: NOBODY, x: p.x + 0.15, y: p.y + 0.15, w: 0.7, d: 0.7, turn: 0, present: p.id });
    if (home.peddler) {
      const spot = peddlerSpot(room, size, home.presents ?? []);
      if (spot) extras.push({ item: NOBODY, x: spot.x + 0.1, y: spot.y + 0.1, w: 0.8, d: 0.8, turn: 0, peddler: true });
    }
  }

  // ── 끌어서 옮기기 ──
  function svgPoint(e: RPointerEvent) {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM()!.inverse());
  }

  /** 벽 장식: 화면 좌표의 오른쪽 벽·왼쪽 벽 위 자리(u 는 벽을 따라, w 는 위에서 아래로) */
  function onWalls(sx: number, sy: number) {
    const ur = sx / 28;
    const ul = (sx + 28 * size) / 28;
    return { right: [ur, (sy - 14 * ur + 28 * WALL_H) / 28], left: [ul, (sy + 14 * ul - 14 * size + 28 * WALL_H) / 28] } as const;
  }

  /**
   * 손가락이 물건의 어디를 잡았나: 끄는 동안 그 거리를 지켜 물건이 손가락 밑으로 튀지 않는다.
   * 가구 위의 소품은 그 윗면 높이의 판에서 잰다(판을 옮겨 가도 잡은 곳이 손가락 밑에 남는다).
   */
  function grabAt(item: ItemView, sx: number, sy: number): number[] {
    if (itemDef(item.key)?.kind === "wall") return [onWalls(sx, sy)[item.wall === "left" ? "left" : "right"][0] - item.x];
    const z = perched.get(item.id)?.z ?? 0;
    const [gx, gy] = unproj(sx, sy + z * UH);
    return [gx - item.x, gy - item.y];
  }

  function candidate(item: ItemView, sx: number, sy: number, grab: number[]): { to: MoveTo; valid: boolean } | null {
    const def = itemDef(item.key)!;
    if (def.kind === "wall") {
      const walls = onWalls(sx, sy);
      const pick = (wall: "left" | "right") => {
        const [u, w] = walls[wall];
        if (u < -0.5 || u > GRID + 0.5 || w < -0.3 || w > WALL_H + 0.3) return null;
        const pos = clamp(Math.round(u - grab[0]), 0, GRID - def.w);
        return { to: { x: pos, y: 0, turn: 0, wall }, valid: fitsWall(placedList, size, def, wall, pos, item.id) };
      };
      return sx >= 0 ? (pick("right") ?? pick("left")) : (pick("left") ?? pick("right"));
    }
    // 놓아 보는 물건(trial)은 아직 방에 없으니 그 위에는 진짜 물건을 올리지 않는다
    const onTrial = (x: number, y: number) =>
      item.id !== "trial" && perchAt(placedList.filter((p) => p.id !== item.id), item.key, x, y, item.turn)?.on === "trial";
    const fits = (x: number, y: number) => fitsFloor(placedList, size, def, x, y, item.turn, item.id) && !onTrial(x, y);
    // 작은 소품: 손가락 아래에 보이는 윗면(그 높이의 판에서 잡은 곳이 그 칸에 드는 윗면 가운데 화면 앞쪽 것)에 올린다
    if (BASES[item.key]) {
      let best: { x: number; y: number; depth: number } | null = null;
      for (const t of topCells(placedList.filter((p) => p.id !== item.id))) {
        const [tx, ty] = unproj(sx, sy + t.z * UH);
        const x = Math.round(tx - grab[0]);
        const y = Math.round(ty - grab[1]);
        if (x !== t.x || y !== t.y) continue;
        if (!best || tx + ty > best.depth) best = { x, y, depth: tx + ty };
      }
      if (best) return { to: { x: best.x, y: best.y, turn: item.turn, wall: null }, valid: fits(best.x, best.y) };
    }
    const [gx, gy] = unproj(sx, sy);
    const fp = footprint(def, item.turn);
    const x = clamp(Math.round(gx - grab[0]), 0, GRID - fp.w);
    const y = clamp(Math.round(gy - grab[1]), 0, GRID - fp.d);
    return { to: { x, y, turn: item.turn, wall: null }, valid: fits(x, y) };
  }

  /** 손가락(또는 마우스)을 누른다. 꾸미기 중이면 바로 잡고, 아니면 길게 누르기를 기다린다. */
  function begin(e: RPointerEvent, item: ItemView | null) {
    if (!e.isPrimary || e.button !== 0) return;
    const prev = press.current;
    if (prev?.hold) clearTimeout(prev.hold);
    const p = svgPoint(e);
    const pr: Press = { pointerId: e.pointerId, id: item?.id ?? null, x0: e.clientX, y0: e.clientY, grab: item ? grabAt(item, p.x, p.y) : [], live: false, lifted: false, valid: true };
    press.current = pr;
    if (!item) return;
    if (editing) {
      svgRef.current?.setPointerCapture(e.pointerId);
      return;
    }
    pr.hold = setTimeout(() => {
      if (press.current !== pr) return;
      pr.hold = undefined;
      pr.lifted = true;
      try {
        svgRef.current?.setPointerCapture(pr.pointerId);
      } catch {
        // 손가락이 이미 떨어졌다
      }
      onLift?.(item.id);
    }, HOLD_MS);
  }

  /** 누른 자리 아래의 물건들(위에 그린 것부터, 겹친 것까지) */
  function itemsAt(x: number, y: number) {
    const out: string[] = [];
    for (const el of document.elementsFromPoint(x, y)) {
      const id = el.closest("[data-item]")?.getAttribute("data-item");
      if (id && !out.includes(id) && room.some((i) => i.id === id)) out.push(id);
    }
    return out;
  }

  function onItemDown(e: RPointerEvent, item: ItemView) {
    if (editing) {
      e.stopPropagation();
      // 겹친 물건 위: 고른 것이 그 아래에 있으면 고른 것을 잡고(끌면 그것이 옮겨진다), 끌지 않고 떼면 다음 물건을 고른다.
      // 그래서 같은 자리를 누를 때마다 겹친 물건이 돌아가며 골라진다.
      const stack = itemsAt(e.clientX, e.clientY);
      const at = selected ? stack.indexOf(selected) : -1;
      const sel = at >= 0 && stack.length > 1 ? room.find((i) => i.id === selected) : undefined;
      if (sel) {
        begin(e, sel);
        if (press.current) press.current.cycle = stack[(at + 1) % stack.length];
        return;
      }
      if (selected !== item.id) onSelect?.(item.id);
      begin(e, item);
    } else if (onLift) begin(e, item);
  }

  function onMovePointer(e: RPointerEvent) {
    const pr = press.current;
    if (!pr || pr.pointerId !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - pr.x0, e.clientY - pr.y0);
    const far = dist >= SLOP;
    if (pr.hold) {
      // 들어 올리기 전에 움직였으면 화면을 넘기는 것이다(방 어디서나 꾹 누르기와 같은 기준 - src/room/hold.tsx)
      if (dist >= holdSlop(e.pointerType)) {
        clearTimeout(pr.hold);
        press.current = null;
      }
      return;
    }
    if (!pr.live && !far) return;
    pr.live = true;
    if (!pr.id || (!editing && !pr.lifted)) return;
    const item = room.find((i) => i.id === pr.id);
    if (!item) return;
    const p = svgPoint(e);
    const c = candidate(item, p.x, p.y, pr.grab);
    if (!c) return;
    const same = pr.to && c.to.x === pr.to.x && c.to.y === pr.to.y && c.to.wall === pr.to.wall;
    pr.to = c.to;
    pr.valid = c.valid;
    if (!same) setDrag({ id: item.id, to: c.to, valid: c.valid });
  }

  function onUp(e: RPointerEvent) {
    const pr = press.current;
    if (!pr || pr.pointerId !== e.pointerId) return;
    if (pr.hold) clearTimeout(pr.hold);
    press.current = null;
    setDrag(null);
    // 겹친 물건 위를 끌지 않고 눌렀다 뗐다: 그 자리의 다음 물건을 고른다
    if (editing && pr.cycle && !pr.live) {
      onSelect?.(pr.cycle);
      return;
    }
    // 꾸미기 중 빈 곳을 눌렀다 떼면 고른 것을 놓는다(쓸어 넘긴 것은 아니다)
    if (!pr.id) {
      if (editing && !pr.live) onSelect?.(null);
      return;
    }
    const item = room.find((i) => i.id === pr.id);
    const to = pr.to;
    if (!item || !to || !pr.live || (to.x === item.x && to.y === item.y && to.wall === item.wall)) return;
    if (pr.valid) onMove?.(item, to);
    else onBlocked?.();
  }

  function onCancel(e: RPointerEvent) {
    const pr = press.current;
    if (!pr || pr.pointerId !== e.pointerId) return;
    if (pr.hold) clearTimeout(pr.hold);
    press.current = null;
    setDrag(null);
  }

  function onBackgroundDown(e: RPointerEvent) {
    if (editing) begin(e, null);
  }

  // 손가락이 물건을 잡았으면 화면이 넘어가지 않게 한다(꾸미기 중 물건 위에서 시작한 손짓, 길게 눌러 들어 올린 뒤).
  // React 의 터치 처리기는 막을 수 없는(passive) 것이라 직접 단다. 빈 곳에서 시작한 손짓은 그대로 화면을 넘긴다.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const start = (e: TouchEvent) => {
      // 두 번째 손가락이 닿으면 방을 키우는 손짓이다(src/room/zoom.tsx): 기다리던 길게 누르기와 끌던 물건을 놓는다
      if (e.touches.length >= 2) {
        const pr = press.current;
        if (pr?.hold) clearTimeout(pr.hold);
        press.current = null;
        setDrag(null);
        return;
      }
      if (editingRef.current && (e.target as Element | null)?.closest?.("[data-item],[data-grab]")) e.preventDefault();
    };
    const move = (e: TouchEvent) => {
      const pr = press.current;
      if (pr && pr.id && (pr.lifted || (editingRef.current && !pr.hold))) e.preventDefault();
    };
    const menu = (e: Event) => e.preventDefault();
    svg.addEventListener("touchstart", start, { passive: false });
    svg.addEventListener("touchmove", move, { passive: false });
    svg.addEventListener("contextmenu", menu);
    return () => {
      svg.removeEventListener("touchstart", start);
      svg.removeEventListener("touchmove", move);
      svg.removeEventListener("contextmenu", menu);
    };
  }, []);

  // 화면을 떠나면(다른 칸, 꾸미기 끝) 기다리던 길게 누르기를 버린다
  useEffect(
    () => () => {
      const pr = press.current;
      if (pr?.hold) clearTimeout(pr.hold);
    },
    [],
  );

  // ── 그리기 ──
  const wallRect = (frame: string, shadeAmt: number, key: string) => (
    <g transform={frame} key={key}>
      <rect x={0} y={0} width={GRID} height={WALL_H} fill={wp.base} />
      <rect x={0} y={0} width={GRID} height={WALL_H} fill={`url(#wp-${uid})`} />
      {shadeAmt > 0 && <rect x={0} y={0} width={GRID} height={WALL_H} fill={`rgba(30,40,40,${shadeAmt})`} />}
      <rect x={0} y={WALL_H - 0.14} width={GRID} height={0.14} fill={shade(wp.base, -0.18)} />
    </g>
  );

  const cleanliness = home.cleanliness;
  const flies = home.dirt.length >= 10;

  /** 물건 그림 묶음의 id(앉은 사람 사이로 나뉜 물건은 조각마다): 실루엣의 mask 가 <use> 로 그 모양을 빌린다 */
  const arts = new Map<string, string[]>();
  const artId = (key: string) => `${uid}-art-${key}`;
  /** 앉은 사람 사이로 나뉜 물건을 그린 차례(조각과 그 사이의 사람): 실루엣의 mask 도 같은 차례로 칠한다 */
  const seqs = new Map<string, Paint[]>();
  const ghostKey = (id: string) => id.replace(/[^\w-]/g, "");
  /** 방에 그린 사람 몸의 id: 뒤 사람의 실루엣 mask 가 <use> 로 그 몸을 빌려 뺀다(실루엣 사본에는 달지 않는다) */
  const bodyId = (id: string) => `${uid}-body-${ghostKey(id)}`;

  const actorNode = (id: string, mode: "full" | "draw" | "hit" = "full", copy = false) => {
    const who = people[id];
    return stage ? (
      <ActorNode
        key={`actor-${mode}-${id}`}
        stage={stage}
        id={id}
        label={who?.label ?? "사람"}
        tag={who?.tag}
        light={who?.light}
        onTap={onActor}
        mode={mode}
        domId={mode === "hit" || copy ? undefined : bodyId(id)}
      />
    ) : null;
  };

  const itemNode = (e: FloorEntry, ghost = false): ReactNode => {
    if (e.actor) return actorNode(e.actor);
    if (e.present) {
      const p = (home.presents ?? []).find((q) => q.id === e.present);
      if (!p) return null;
      arts.set(`present-${p.id}`, [artId(`present-${p.id}`)]);
      const open = () => onPresent?.(p.id);
      return (
        <g
          key={`present-${p.id}`}
          data-present={p.id}
          className={onPresent ? "room-tappable" : undefined}
          role={onPresent ? "button" : "img"}
          tabIndex={onPresent ? 0 : undefined}
          aria-label={p.toMe ? `${p.from}님이 둔 선물 상자, 풀기` : `${p.from}님이 둔 선물 상자`}
          onPointerDown={(ev) => ev.stopPropagation()}
          onClick={(ev) => {
            ev.stopPropagation();
            open();
          }}
          onKeyDown={(ev) => {
            if (ev.key !== "Enter" && ev.key !== " ") return;
            ev.preventDefault();
            open();
          }}
        >
          <g id={artId(`present-${p.id}`)}>
            <PresentBox x={p.x} y={p.y} toMe={p.toMe} />
          </g>
        </g>
      );
    }
    if (e.peddler && home.peddler) {
      const at = { x: Math.round(e.x - 0.1), y: Math.round(e.y - 0.1) };
      arts.set("peddler", [artId("peddler")]);
      return (
        <g
          key="peddler"
          data-peddler=""
          className={onPeddler ? "room-tappable" : undefined}
          role={onPeddler ? "button" : "img"}
          tabIndex={onPeddler ? 0 : undefined}
          aria-label={home.peddler.sky === "snow" ? "눈 오는 날 찾아온 장수" : "비 오는 날 찾아온 장수"}
          onPointerDown={(ev) => ev.stopPropagation()}
          onClick={(ev) => {
            ev.stopPropagation();
            onPeddler?.();
          }}
          onKeyDown={(ev) => {
            if (ev.key !== "Enter" && ev.key !== " ") return;
            ev.preventDefault();
            onPeddler?.();
          }}
        >
          <g id={artId("peddler")}>
            <PeddlerStall x={at.x} y={at.y} sky={home.peddler.sky} />
          </g>
        </g>
      );
    }
    // 가구 위에 올린 소품은 그 윗면 높이로 올려 그린다(그림은 바닥에 둘 때와 같다)
    const [tx, ty] = e.perch ? proj(e.perch.origin[0], e.perch.origin[1], e.perch.z) : proj(e.x, e.y);
    const isSel = editing && selected === e.item.id;
    const def = itemDef(e.item.key);
    const ctx = cached(`${ghost ? "g" : ""}${e.item.id}`, {
      ...ctxBase,
      id: `${uid}-${ghost ? "g" : ""}${e.item.id}`,
      plant: e.item.plant,
      tank: e.item.tank,
      flag: e.item.key === "mailbox" ? Boolean(mailFlag) : undefined,
      engrave: e.item.engrave,
      on: !ghost && (isOn(e.item.key, e.item.on, lit) || e.item.id === open),
      meal: !ghost && e.item.id === mealTable ? mealBits : undefined,
      box: !ghost && e.item.id === mealTable && boxBits ? boxBits : undefined,
    });
    const sitters = ghost ? undefined : seated.get(e.item.id);
    const rug = Boolean(def?.under) && !editing && Boolean(onFloor);
    let art: ReactNode;
    if (sitters?.length) {
      const split = drawItemSplit(e.item.key, ctx, asTurn(e.turn), sitters.map((s) => ({ b: occupantBounds(s.spot), cover: TUCK ? s.spot.cover : undefined })));
      arts.set(e.item.id, split.parts.map((_, k) => artId(`${e.item.id}-${k}`)));
      seqs.set(
        e.item.id,
        split.parts.flatMap((_, k): Paint[] => [{ art: artId(`${e.item.id}-${k}`) }, ...(k < split.order.length ? [{ actor: sitters[split.order[k]].id }] : [])]),
      );
      art = split.parts.map((part, k) => (
        <Fragment key={k}>
          <g id={artId(`${e.item.id}-${k}`)} transform={`translate(${tx} ${ty})`}>{part}</g>
          {k < split.order.length && actorNode(sitters[split.order[k]].id, "draw")}
        </Fragment>
      ));
      art = (
        <>
          {art}
          {TUCK && sitters.map((s) => (s.spot.lump ? <Lump key={`lump-${s.id}`} spot={s.spot} /> : null))}
        </>
      );
    } else {
      if (!ghost) arts.set(e.item.id, [artId(e.item.id)]);
      const area = e.perch ? (turnedBase(e.item.key, e.turn) ?? undefined) : undefined;
      art = (
        <>
          {e.perch && area && <PerchShadow perch={e.perch} area={area} />}
          <g id={ghost ? undefined : artId(e.item.id)} transform={`translate(${tx} ${ty})`}>
            {!ghost && <HitBox itemKey={e.item.key} area={area} />}
            <FloorArt itemKey={e.item.key} turn={asTurn(e.turn)} ctx={ctx} bare={Boolean(e.perch)} covers={covers.get(e.item.id)} />
          </g>
        </>
      );
    }
    return (
      <g
        key={(ghost ? "ghost-" : "") + e.item.id}
        className={`${ghost ? "room-ghost" : isSel ? "room-selected" : editing ? "room-editable" : onItem || rug ? "room-tappable" : ""}${e.item.id === "trial" ? " room-trial" : ""}` || undefined}
        onPointerDown={ghost ? undefined : (ev) => onItemDown(ev, e.item)}
        onClick={ghost || editing ? undefined : rug ? (ev) => floorTap(ev) : (ev) => onItem?.(e.item, itemTap(ev, e.item, e))}
        {...(ghost ? {} : itemA11y(e.item))}
      >
        {art}
      </g>
    );
  };

  /**
   * 물건을 누른 곳(방 좌표): 바닥 물건은 그 모양(tapShape)에 시선이 처음 닿는 곳(tapPoint), 벽 장식은 그 벽을 따라 어디
   * (오른쪽 벽은 x, 왼쪽 벽은 y).
   * 키보드가 낸 누르기(detail 0)는 누른 곳이 없다.
   */
  function itemTap(ev: React.MouseEvent, item: ItemView, e?: FloorEntry): { x: number; y: number } | undefined {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    const def = itemDef(item.key);
    if (!svg || !ctm || !def || ev.detail === 0) return undefined;
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const q = pt.matrixTransform(ctm.inverse());
    if (def.kind === "wall") {
      // 오른쪽 벽(y = 0)의 점은 화면 x 가 x·TW/2, 왼쪽 벽(x = 0)의 점은 −y·TW/2
      const u = q.x / (TW / 2);
      return item.wall === "left" ? { x: 0, y: clamp(-u, 0, size) } : { x: clamp(u, 0, size), y: 0 };
    }
    const shape = tapShape(item.key, e?.x ?? item.x, e?.y ?? item.y, e?.turn ?? item.turn, def.h);
    return shape ? tapPoint(q.x, q.y, shape.solids, shape.floor) : undefined;
  }

  /** 꾸미기 밖에서 바닥을 눌렀다: 그 자리(방 좌표)로 */
  function floorTap(ev: React.MouseEvent) {
    if (editing || !onFloor) return;
    const svg = svgRef.current;
    if (!svg) return;
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const q = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    const [gx, gy] = unproj(q.x, q.y);
    if (gx < 0 || gy < 0 || gx > size || gy > size) return;
    onFloor(gx, gy);
  }

  /** 물건마다 이름을 붙이고 키보드로도 고를 수 있게 한다. */
  const itemA11y = (item: ItemView) => {
    const def = itemDef(item.key);
    const name = def?.name ?? "물건";
    if (!editing && !onItem) return { "data-item": item.id };
    return {
      "data-item": item.id,
      role: "button",
      tabIndex: 0,
      "aria-label": editing ? `${name} ${selected === item.id ? "고름, 화살표로 옮기기" : "고르기"}` : toggleOf(item.key) && isOn(item.key, item.on, lit) ? `${name}, 켜짐` : name,
      "aria-pressed": editing ? selected === item.id : undefined,
      onKeyDown: (ev: React.KeyboardEvent) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        ev.preventDefault();
        if (editing) onSelect?.(selected === item.id ? null : item.id);
        else onItem?.(item);
      },
    };
  };

  /** 꾸미기 중 고른 물건을 화살표로 한 칸씩 옮기고, R 로 돌린다(Shift+R 은 반대로). */
  function onKey(ev: React.KeyboardEvent) {
    if (!editing || !selected) return;
    const item = room.find((i) => i.id === selected);
    const def = item && itemDef(item.key);
    if (!item || !def) return;
    if ((ev.key === "r" || ev.key === "R") && def.kind !== "wall" && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      ev.preventDefault();
      const p = placedList.find((x) => x.id === item.id)!;
      onMove?.(item, { x: item.x, y: item.y, turn: nextTurn(placedList, size, def, p, ev.shiftKey ? -1 : 1).turn, wall: null });
      return;
    }
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = step[ev.key];
    if (!d) return;
    ev.preventDefault();
    if (def.kind === "wall") {
      const pos = item.x + (d[0] || d[1]) * (item.wall === "left" ? -1 : 1);
      if (fitsWall(placedList, size, def, item.wall ?? "right", pos, item.id)) onMove?.(item, { x: pos, y: 0, turn: 0, wall: item.wall });
    } else if (fitsFloor(placedList, size, def, item.x + d[0], item.y + d[1], item.turn, item.id))
      onMove?.(item, { x: item.x + d[0], y: item.y + d[1], turn: item.turn, wall: null });
  }

  const needs = (e: FloorEntry): ReactNode => {
    if (!showNeeds || editing) return null;
    const def = itemDef(e.item.key);
    const [x, y] = proj(e.x + e.w / 2, e.y + e.d / 2, def?.kind === "tank" ? 1.6 : 1.9);
    let icon: ReactNode = null;
    if (e.item.plant?.ready) icon = <path d="M0 -6 L1.6 -1.6 L6 0 L1.6 1.6 L0 6 L-1.6 1.6 L-6 0 L-1.6 -1.6 Z" fill="#F2C230" stroke="#B88A12" strokeWidth={0.6} />;
    else if (e.item.plant && e.item.plant.water < 30) icon = <path d="M0 -6 C 3 -2 4.5 0.5 4.5 2.2 A 4.5 4.5 0 0 1 -4.5 2.2 C -4.5 0.5 -3 -2 0 -6 Z" fill="#5BA7D8" stroke="#2F7DB0" strokeWidth={0.6} />;
    else if (e.item.tank && e.item.tank.fish.some((f) => f.hunger < 30)) icon = <g fill="#C98A4B"><circle cx={-2.5} cy={0} r={1.6} /><circle cx={1.5} cy={-1.5} r={1.4} /><circle cx={2} cy={2} r={1.5} /></g>;
    else if (e.item.tank && e.item.tank.clarity < 40) icon = <g fill="none" stroke="#5BA7D8" strokeWidth={0.9}><circle cx={-2} cy={1} r={2} /><circle cx={2.5} cy={-2.5} r={1.5} /></g>;
    if (!icon) return null;
    return (
      <g
        key={`need-${e.item.id}`}
        transform={`translate(${x} ${y})`}
        className="need-bob room-tappable"
        role="button"
        aria-label={`${itemDef(e.item.key)?.name ?? "물건"} 돌보기`}
        onClick={(ev) => {
          ev.stopPropagation();
          onItem?.(e.item);
        }}
      >
        <circle r={22} fill="transparent" />
        <circle r={8.5} fill="rgba(255,255,255,.92)" stroke="rgba(0,0,0,.12)" />
        {icon}
      </g>
    );
  };

  /** 돌봄 아이콘 하나: 가구 위에 뜬 흰 동그라미(등불색 테두리 - 누를 것)와 그 그림. 누르면 그 돌봄이 필요한 사람을 다 돌본다. */
  const carePin = (p: { item: string; act: CarePinAct; label: string }): ReactNode => {
    if (editing) return null;
    const e = floorItems.find((f) => f.item.id === p.item);
    const def = e && itemDef(e.item.key);
    if (!e || !def) return null;
    // 가구 위의 소품(레코드 플레이어)은 그 위에
    const [x, y] = e.perch ? proj(e.perch.at[0], e.perch.at[1], e.perch.z + def.h + 0.55) : proj(e.x + e.w / 2, e.y + e.d / 2, Math.max(def.h + 0.55, 1.5));
    const run = () => onCare?.(p.act, p.item);
    return (
      <g
        key={`care-${p.act}-${p.item}`}
        transform={`translate(${x} ${y})`}
        className="need-bob care-pin room-tappable"
        role="button"
        tabIndex={0}
        aria-label={p.label}
        data-care={p.act}
        onClick={(ev) => {
          ev.stopPropagation();
          run();
        }}
        onKeyDown={(ev) => {
          if (ev.key !== "Enter" && ev.key !== " ") return;
          ev.preventDefault();
          run();
        }}
      >
        <circle r={22} fill="transparent" />
        <path d="M -3.4 9.6 L 0 13.6 L 3.4 9.6 Z" className="care-pin-tail" />
        <circle r={10.5} className="care-pin-bg" />
        {CARE_GLYPH[p.act]}
      </g>
    );
  };

  const sorted = depthSort(floorItems);
  const drawn = standing.length || extras.length ? depthSort([...floorItems, ...standing, ...extras]) : sorted;
  const hidden = useMemo(() => hiddenItems(placedList), [placedList]);

  // 물건 뒤에 간 사람·동물(src/room/ghosts.ts): 그리는 차례에서 사람보다 뒤에 오는 물건이 몸을 가리면, 그 물건 바로 다음에
  // 가려진 몸을 그 물건의 그림 모양 안에서만 옅은 실루엣으로 다시 그린다. 그 물건보다 앞에 선 것(다른 물건, 사람)은 그 뒤에
  // 그리니 실루엣도 덮는다. 꾸미는 동안은 사람이 없다.
  const itemNodes = drawn.map((e) => itemNode(e));
  const layerOf = (e: FloorEntry): Layer => {
    if (e.actor) return { ids: [], box: [0, 0, 0, 0], hull: [], actor: e.actor };
    const h = e.present ? 0.8 : e.peddler ? 2 : (itemDef(e.item.key)?.h ?? 1);
    const ids = arts.get(e.present ? `present-${e.present}` : e.peddler ? "peddler" : e.item.id) ?? [];
    const sitters = e.present || e.peddler ? undefined : seated.get(e.item.id)?.map((s) => s.id);
    const seq = e.present || e.peddler ? undefined : seqs.get(e.item.id);
    const z = e.perch?.z ?? 0;
    return { ids, box: screenBox(e.x, e.y, e.w, e.d, h, 10, z), hull: screenHull(e.x, e.y, e.w, e.d, h, z), ...(sitters ? { sitters } : {}), ...(seq ? { seq } : {}) };
  };
  const ghostsAfter: Ghost[][] =
    stage && !editing
      ? planGhosts(drawn.map(layerOf), (id) => {
          const a = actors.find((x) => x.id === id);
          return a ? actorBox(a.x, a.y) : null;
        })
      : [];
  const ghostIds = [...new Set(ghostsAfter.flat().map((g) => g.id))];
  const ghostNode = (g: Ghost) => {
    const key = `${ghostKey(g.id)}-${ghostKey(g.occ[0])}`;
    // mask 는 그린 차례대로: 가린 물건 그림은 희게(남김), 그 사이에 앉은 사람과 앞에 그린 사람의 몸은 검게(뺌). 이어진 같은 칸은 한 묶음.
    const runs: Paint[][] = [];
    for (const p of g.paint) {
      const last = runs[runs.length - 1];
      if (last && ("art" in last[0]) === ("art" in p)) last.push(p);
      else runs.push([p]);
    }
    return (
      <GhostGate key={`ghost-${key}`} stage={stage!} id={g.id} hull={g.hull}>
        <mask id={`${uid}-gm-${key}`}>
          {runs.map((run, r) => (
            <g key={r} filter={`url(#${uid}-${"art" in run[0] ? "solid" : "cut"})`} data-ghost-cut={"art" in run[0] ? undefined : run.map((p) => ("actor" in p ? p.actor : "")).join(" ")}>
              {run.map((p) => {
                const href = "art" in p ? p.art : bodyId(p.actor);
                return <use key={href} href={`#${href}`} />;
              })}
            </g>
          ))}
        </mask>
        <g className="actor-ghost" filter={`url(#${uid}-gf-${ghostKey(g.id)})`} mask={`url(#${uid}-gm-${key})`} pointerEvents="none" aria-hidden>
          {actorNode(g.id, "draw", true)}
        </g>
      </GhostGate>
    );
  };

  return (
    <svg
      ref={svgRef}
      viewBox={roomBox(size).join(" ")}
      className="room-svg"
      role="group"
      aria-label={label}
      onKeyDown={onKey}
      onPointerMove={onMovePointer}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
      onPointerDown={onBackgroundDown}
    >
      <defs>
        <Wallpaper id={`wp-${uid}`} kind={home.wallpaper} ink={wp.ink} />
        <FloorPattern id={`fl-${uid}`} kind={home.floor} ink={fl.ink} />
        <radialGradient id={`glow-${uid}`}>
          <stop offset="0" stopColor="#FFE2A0" stopOpacity="0.85" />
          <stop offset="0.45" stopColor="#FFD27A" stopOpacity="0.32" />
          <stop offset="1" stopColor="#FFD27A" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* 벽 */}
      {wallRect(LEFT_WALL_FRAME, 0.05, "lw")}
      {wallRect(RIGHT_WALL_FRAME, 0, "rw")}
      <polygon points={pts([[-T, -T, WALL_H], [GRID, -T, WALL_H], [GRID, 0, WALL_H], [0, 0, WALL_H], [0, GRID, WALL_H], [-T, GRID, WALL_H]])} fill={shade(wp.base, 0.35)} stroke={shade(wp.base, -0.25)} strokeWidth={0.6} />
      <polygon points={pts([[GRID, -T, -SLAB], [GRID, 0, -SLAB], [GRID, 0, WALL_H], [GRID, -T, WALL_H]])} fill={shade(wp.base, -0.22)} />
      <polygon points={pts([[-T, GRID, -SLAB], [0, GRID, -SLAB], [0, GRID, WALL_H], [-T, GRID, WALL_H]])} fill={shade(wp.base, -0.1)} />
      {cleanliness < 50 && <Cobweb />}

      {/* 바닥 */}
      <polygon points={pts([[0, GRID, -SLAB], [GRID, GRID, -SLAB], [GRID, GRID, 0], [0, GRID, 0]])} fill={shade(fl.base, -0.28)} />
      <polygon points={pts([[GRID, 0, -SLAB], [GRID, GRID, -SLAB], [GRID, GRID, 0], [GRID, 0, 0]])} fill={shade(fl.base, -0.4)} />
      <g transform={FLOOR_FRAME} onClick={editing ? undefined : floorTap} data-floor="">
        <rect x={0} y={0} width={GRID} height={GRID} fill={fl.base} />
        <rect x={0} y={0} width={GRID} height={GRID} fill={`url(#fl-${uid})`} />
        {editing &&
          Array.from({ length: GRID + 1 }, (_, i) => (
            <g key={i} stroke="rgba(255,255,255,.7)" strokeWidth={0.025}>
              <line x1={i} y1={0} x2={i} y2={GRID} />
              <line x1={0} y1={i} x2={GRID} y2={i} />
            </g>
          ))}
      </g>

      {/* 벽 장식 */}
      {wallItems.map((i) => {
        const p = position(i);
        const isSel = editing && selected === i.id;
        return (
          <g
            key={i.id}
            className={editing ? "room-editable" : onItem ? "room-tappable" : undefined}
            onPointerDown={(ev) => onItemDown(ev, i)}
            onClick={editing ? undefined : (ev) => onItem?.(i, itemTap(ev, i))}
            {...itemA11y(i)}
          >
            {/* 벽 면의 좌표는 안쪽 g 에: 누르는 g 에 걸면 그 위의 포커스 표시가 벽 면의 배율만큼 커진다 */}
            <g transform={p.wall === "left" ? LEFT_WALL_FRAME : RIGHT_WALL_FRAME}>
              {isSel && (
                <rect
                  x={p.x}
                  y={0.4}
                  width={itemDef(i.key)!.w}
                  height={1.75}
                  rx={0.06}
                  style={drag && !drag.valid ? { fill: "color-mix(in oklab, var(--reject) 25%, transparent)", stroke: "var(--reject)" } : { fill: "color-mix(in oklab, var(--foreground) 18%, transparent)", stroke: "var(--foreground)" }}
                  strokeWidth={0.04}
                  strokeDasharray="0.14 0.08"
                />
              )}
              <rect x={p.x} y={0.35} width={itemDef(i.key)!.w} height={1.85} fill="transparent" />
              {drawWall(i.key, p.x, {
                ...ctxBase,
                id: `${uid}-${i.id}`,
                wall: p.wall === "left" ? "left" : "right",
                engrave: i.engrave,
                on: isOn(i.key, i.on, lit),
                ...(i.key === "wall_photo"
                  ? { photo: typeof home.photos[i.id] === "number" ? `/api/photos/${i.id}?v=${home.photos[i.id]}` : undefined, blur: home.photos[i.id] === null }
                  : {}),
              })}
            </g>
          </g>
        );
      })}

      {/* 기념일: 벽 위의 깃발 줄, 바닥의 꽃가루 */}
      {party && !editing && (
        <g pointerEvents="none">
          <g transform={RIGHT_WALL_FRAME}>
            <Bunting size={size} />
          </g>
          <g transform={LEFT_WALL_FRAME}>
            <Bunting size={size} />
          </g>
          <g transform={FLOOR_FRAME}>
            <Confetti size={size} />
          </g>
        </g>
      )}

      {/* 러그 */}
      {unders.map((e) => itemNode(e))}

      {/* 고른 물건의 자리: 이 자리를 눌러도 그 물건을 잡는다(러그는 이 자리에 덮인다) */}
      {editing &&
        [...floorItems, ...unders]
          .filter((e) => e.item.id === selected && !e.perch)
          .map((e) => (
            <g key="sel" data-grab="" onPointerDown={(ev) => onItemDown(ev, e.item)} style={drag && !drag.valid ? { fill: "color-mix(in oklab, var(--reject) 35%, transparent)", stroke: "var(--reject)" } : { fill: "color-mix(in oklab, var(--foreground) 22%, transparent)", stroke: "var(--foreground)" }}>
              <Flat x={e.x} y={e.y} w={e.w} d={e.d} fill="inherit" stroke="inherit" />
            </g>
          ))}

      {/* 먼지 */}
      {home.dirt.map((s) => {
        const [sx, sy] = proj(s.x + 0.5, s.y + 0.5);
        return (
          <g
            key={s.id}
            data-dirt={s.id}
            className={editing ? undefined : "dirt"}
            pointerEvents={editing ? "none" : undefined}
            onClick={(ev) => {
              ev.stopPropagation();
              onDirt?.(s.id);
            }}
            role="button"
            tabIndex={editing ? -1 : 0}
            onKeyDown={(ev) => {
              if (ev.key !== "Enter" && ev.key !== " ") return;
              ev.preventDefault();
              onDirt?.(s.id);
            }}
            aria-label="먼지 치우기"
          >
            <ellipse cx={sx} cy={sy - 3} rx={32} ry={29} fill="transparent" />
            {drawDirt(s.kind, sx, sy)}
          </g>
        );
      })}

      {/* 이웃이 두고 간 꽃 */}
      {!editing &&
        home.traces.map((tr) => {
          const [fx, fy] = proj(tr.x, tr.y);
          return (
            <g
              key={tr.id}
              data-trace={tr.id}
              className="room-tappable"
              role="button"
              tabIndex={0}
              aria-label={`${tr.name}님이 두고 간 꽃`}
              onClick={(ev) => {
                ev.stopPropagation();
                onTrace?.(tr.id);
              }}
              onKeyDown={(ev) => {
                if (ev.key !== "Enter" && ev.key !== " ") return;
                ev.preventDefault();
                onTrace?.(tr.id);
              }}
            >
              <circle cx={fx} cy={fy - 5} r={14} fill="transparent" />
              <Flower kind={tr.kind} x={fx} y={fy} />
            </g>
          );
        })}

      {/* 가구와 사람, 물건에 가려진 사람·동물의 실루엣(가린 물건 바로 다음에) */}
      {ghostIds.length > 0 && (
        <defs>
          {/* 가린 물건의 모양: 칠한 곳은 희게, 그림자·빛 번짐처럼 옅은 곳(알파 0.75 아래)은 가린 것으로 치지 않는다 */}
          <filter id={`${uid}-solid`} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
            <feComponentTransfer>
              <feFuncR type="linear" slope={0} intercept={1} />
              <feFuncG type="linear" slope={0} intercept={1} />
              <feFuncB type="linear" slope={0} intercept={1} />
              <feFuncA type="discrete" tableValues="0 0 0 1" />
            </feComponentTransfer>
          </filter>
          {/* 앞 사람의 몸 모양(발밑 그림자처럼 옅은 곳은 빼고 - 실루엣의 몸과 같은 기준): 검게 칠해 그 자리의 뒤 사람 실루엣을 뺀다 */}
          <filter id={`${uid}-cut`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
            <feComponentTransfer>
              <feFuncR type="linear" slope={0} intercept={0} />
              <feFuncG type="linear" slope={0} intercept={0} />
              <feFuncB type="linear" slope={0} intercept={0} />
              <feFuncA type="discrete" tableValues="0 1 1" />
            </feComponentTransfer>
          </filter>
          {ghostIds.map((id) => {
            const tone = ghostTone(stage!.view(id));
            return (
              <filter key={id} id={`${uid}-gf-${ghostKey(id)}`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
                {/* 몸의 모양(발밑 그림자처럼 옅은 곳은 빼고), 그 둘레의 진한 테두리 한 줄(몸 밖으로만)과 옅게 칠한 속 */}
                <feComponentTransfer in="SourceAlpha" result="solid">
                  <feFuncA type="discrete" tableValues="0 1 1" />
                </feComponentTransfer>
                <feMorphology in="solid" operator="dilate" radius={1} result="fat" />
                <feComposite in="fat" in2="solid" operator="out" result="ring" />
                <feFlood floodColor={tone.line} floodOpacity={0.95} result="lineColor" />
                <feComposite in="lineColor" in2="ring" operator="in" result="edge" />
                <feFlood floodColor={tone.fill} floodOpacity={0.5} result="fillColor" />
                <feComposite in="fillColor" in2="solid" operator="in" result="body" />
                <feMerge>
                  <feMergeNode in="edge" />
                  <feMergeNode in="body" />
                </feMerge>
              </filter>
            );
          })}
        </defs>
      )}
      {drawn.flatMap((_, j) => [itemNodes[j], ...(ghostsAfter[j] ?? []).map(ghostNode)])}
      {/* 앉거나 누운 사람을 누르는 곳: 물건 단추 바깥에 둬야 눌리고 화면 읽기에도 따로 나온다 */}
      {[...seated.values()].flat().map((s) => actorNode(s.id, "hit"))}
      {sorted.map((e) => needs(e))}
      {care.map((p) => carePin(p))}

      {/* 다른 가구에 다 가려진 물건, 위에 선 것들에 다 덮인 러그: 위에 작은 표시(누르면 그 물건) */}
      {[...unders, ...sorted]
        .filter((e) => hidden.has(e.item.id))
        .map((e) => {
          const def = itemDef(e.item.key)!;
          const [hx, hy] = e.perch ? proj(e.perch.at[0], e.perch.at[1], e.perch.z + Math.max(def.h, 0.6) + 0.35) : proj(e.x + e.w / 2, e.y + e.d / 2, Math.max(def.h, 0.6) + 0.35);
          return (
            <g
              key={`hidden-${e.item.id}`}
              transform={`translate(${hx} ${hy})`}
              className="room-tappable"
              role="button"
              aria-label={`가려진 ${def.name}`}
              data-grab=""
              onPointerDown={(ev) => {
                if (!editing) return;
                ev.stopPropagation();
                onSelect?.(e.item.id);
                begin(ev, e.item);
              }}
              onClick={(ev) => {
                ev.stopPropagation();
                if (!editing) onItem?.(e.item);
              }}
            >
              <circle r={22} fill="transparent" />
              <circle r={10} fill="rgba(255,255,255,.94)" stroke="rgba(0,0,0,.18)" />
              {def.kind === "plant" ? (
                <path d="M0 5 C0 1 -4 -2 -5 -5 C-1 -5 1 -2 0 2 C1 -2 3 -5 6 -5 C5 -1 2 1 0 5 Z" fill="#4C7A3C" />
              ) : def.kind === "tank" ? (
                <g fill="#E07B39">
                  <ellipse cx={1} cy={0} rx={4.5} ry={2.8} />
                  <path d="M -3 0 L -6.5 -3 L -6 0 L -6.5 3 Z" />
                </g>
              ) : (
                // 눈: '가려진 것이 여기 있다'(점 셋이면 말줄임·입력 중으로 읽힌다)
                <g stroke="#5B6770" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M -6 0 C -3.6 -4.2 3.6 -4.2 6 0 C 3.6 4.2 -3.6 4.2 -6 0 Z" fill="none" />
                  <circle cx={0} cy={0} r={1.9} fill="#5B6770" stroke="none" />
                </g>
              )}
            </g>
          );
        })}

      {/* 고른 물건의 자리: 물건 위에 점선으로(물건 밑의 칸은 가려진다) */}
      {editing &&
        [...floorItems, ...unders]
          .filter((e) => e.item.id === selected)
          .map((e) => (
            <g key="sel-top" pointerEvents="none" style={{ stroke: drag && !drag.valid ? "var(--reject)" : "var(--foreground)" }}>
              {/* 가구 위의 소품은 그 칸의 윗면에 */}
              <polygon
                points={
                  e.perch
                    ? pts([[e.perch.rect[0], e.perch.rect[1], e.perch.z], [e.perch.rect[2], e.perch.rect[1], e.perch.z], [e.perch.rect[2], e.perch.rect[3], e.perch.z], [e.perch.rect[0], e.perch.rect[3], e.perch.z]])
                    : pts([[e.x, e.y, 0], [e.x + e.w, e.y, 0], [e.x + e.w, e.y + e.d, 0], [e.x, e.y + e.d, 0]])
                }
                fill="none"
                strokeWidth={1.6}
                strokeDasharray="5 4"
              />
            </g>
          ))}

      {/* 가구에 가려진 먼지는 가구 위에 작은 표시로 */}
      {!editing &&
        home.dirt
          .filter((s) => occluded(placedList, s.x, s.y))
          .map((s) => {
            const [sx, sy] = proj(s.x + 0.5, s.y + 0.5);
            return (
              <g
                key={`peek-${s.id}`}
                data-dirt={s.id}
                className="dirt"
                transform={`translate(${sx} ${sy - 4})`}
                role="button"
                tabIndex={-1}
                aria-hidden
                onClick={(ev) => {
                  ev.stopPropagation();
                  onDirt?.(s.id);
                }}
              >
                <circle r={9} fill="rgba(255,255,255,.9)" stroke="rgba(0,0,0,.15)" />
                <circle cx={-2.5} cy={0.5} r={2.6} fill="#A9A6A0" />
                <circle cx={2} cy={-0.5} r={3} fill="#B9B6B0" />
                <circle cx={0} cy={-2.6} r={2.2} fill="#C6C3BD" />
              </g>
            );
          })}

      {/* 밤(방이 어두워진다)과 켠 불빛 */}
      {lit && (
        <g pointerEvents="none">
          {night && (
            <polygon
              points={pts([[0, GRID, 0], [0, GRID, WALL_H], [0, 0, WALL_H], [GRID, 0, WALL_H], [GRID, 0, 0], [GRID, GRID, 0]])}
              fill="rgba(14,18,46,0.34)"
            />
          )}
          {room.map((i) => {
            const def = itemDef(i.key);
            if (!def?.glow) return null;
            // 켜고 끄는 불빛은 켜져 있을 때만
            if (toggleOf(i.key) && !isOn(i.key, i.on, lit)) return null;
            // 불빛이 나는 자리: 벽 장식은 벽의 눈높이, 바닥 물건은 돌린 넓이의 가운데 위쪽. 큰 등일수록 넓게.
            let at: [number, number];
            if (def.kind === "wall") {
              const u = i.x + def.w / 2;
              at = i.wall === "left" ? proj(0, GRID - u, WALL_H - 1.2) : proj(u, 0, WALL_H - 1.2);
            } else {
              const perch = perched.get(i.id);
              const { w, d } = footprint(def, i.turn);
              at = perch ? proj(perch.at[0], perch.at[1], perch.z + def.h * 0.8) : proj(i.x + w / 2, i.y + d / 2, def.h * 0.8);
            }
            const r = def.kind === "wall" ? 64 : 40 + 30 * Math.min(def.h, 1.8);
            return <circle key={`glow-${i.id}`} cx={at[0]} cy={at[1]} r={r} fill={`url(#glow-${uid})`} style={{ mixBlendMode: "screen" }} />;
          })}
        </g>
      )}

      {/* 치운 자리 */}
      {poofs.map((p) => {
        const [sx, sy] = proj(p.x + 0.5, p.y + 0.5);
        return (
          <g key={p.key} className="poof" pointerEvents="none" transform={`translate(${sx} ${sy})`}>
            {[0, 60, 120, 180, 240, 300].map((a) => (
              <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 9} cy={Math.sin((a * Math.PI) / 180) * 4.5} r={3} fill="#fff" />
            ))}
          </g>
        );
      })}

      {flies && (
        <g pointerEvents="none" transform={`translate(${proj(size / 2, size / 2, 1.2).join(" ")})`}>
          <circle className="fly fly-a" r={1.4} fill="#2E3438" />
          <circle className="fly fly-b" r={1.2} fill="#2E3438" />
        </g>
      )}
    </svg>
  );
}

const PARTY = ["#F3A6B4", "#F7C948", "#8CCFC6", "#B8A6E0", "#FFFFFF", "#E0625A"];

/** 벽 꼭대기를 따라 늘어진 삼각 깃발 줄(벽 좌표) */
/** 장수의 수레를 세울 칸: 방 앞쪽(오른쪽 아래·왼쪽 아래 가장자리)부터 물건·선물 상자가 없는 첫 칸 */
function peddlerSpot(room: ItemView[], size: number, presents: { x: number; y: number }[]) {
  const placed: Placed[] = room.map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.turn, wall: i.wall }));
  const box = itemDef("gift_boxes")!;
  const taken = new Set(presents.map((p) => `${p.x},${p.y}`));
  const cells: { x: number; y: number }[] = [];
  for (let k = 0; k < size; k++) {
    cells.push({ x: size - 1, y: size - 1 - k }, { x: size - 1 - k, y: size - 1 });
    cells.push({ x: size - 2, y: size - 1 - k }, { x: size - 1 - k, y: size - 2 });
  }
  return cells.find((c) => c.x >= 0 && c.y >= 0 && !taken.has(`${c.x},${c.y}`) && fitsFloor(placed, size, box, c.x, c.y, 0, undefined)) ?? null;
}

function Bunting({ size }: { size: number }) {
  const n = Math.floor((size - 0.4) / 0.45);
  const sag = (u: number) => 0.34 + 0.12 * Math.sin((Math.PI * (u - 0.2)) / (size - 0.4));
  return (
    <g>
      <path d={Array.from({ length: n + 1 }, (_, i) => `${i ? "L" : "M"} ${0.2 + i * 0.45} ${sag(0.2 + i * 0.45)}`).join(" ")} fill="none" stroke="#93633F" strokeWidth={0.018} />
      {Array.from({ length: n }, (_, i) => {
        const u = 0.2 + i * 0.45 + 0.08;
        const y = sag(u);
        return <path key={i} d={`M ${u} ${y} L ${u + 0.3} ${sag(u + 0.3)} L ${u + 0.15} ${y + 0.28} Z`} fill={PARTY[i % PARTY.length]} stroke="rgba(0,0,0,.12)" strokeWidth={0.008} />;
      })}
    </g>
  );
}

/** 바닥에 흩어진 꽃가루(바닥 좌표) */
function Confetti({ size }: { size: number }) {
  return (
    <g>
      {Array.from({ length: size * 4 }, (_, i) => {
        const x = ((i * 0.618) % 1) * (size - 0.4) + 0.2;
        const y = ((i * 0.377 + 0.13) % 1) * (size - 0.4) + 0.2;
        return <rect key={i} x={x} y={y} width={0.09} height={0.05} rx={0.01} fill={PARTY[i % PARTY.length]} transform={`rotate(${(i * 47) % 180} ${x} ${y})`} opacity={0.9} />;
      })}
    </g>
  );
}

/** 잠든 사람을 이불로 덮고 몸의 둔덕을 그리나: 코드로 그린 사람은 머리만이라 덮고, 손으로 그린 사람은 누운 그림을 다 보인다 */
const TUCK = !DRAWN;

/** 이불 속 몸의 둔덕: 누운 사람의 몸 쪽 이불 위에 */
function Lump({ spot }: { spot: Spot }) {
  const fx = Math.cos(spot.face);
  const fy = Math.sin(spot.face);
  const c = { x: spot.at.x + fx * 0.8, y: spot.at.y + fy * 0.8 };
  const [x, y] = proj(c.x, c.y, spot.z + 0.06);
  const [x2, y2] = proj(c.x + fx, c.y + fy, spot.z + 0.06);
  const ang = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI;
  const color = spot.lump || "#8CCFC6";
  return (
    <g pointerEvents="none" transform={`rotate(${ang.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})`}>
      <ellipse cx={x} cy={y} rx={17} ry={7.5} fill={color} stroke={shade(color, -0.3)} strokeWidth={0.6} />
      <ellipse cx={x - 3} cy={y - 2.2} rx={9} ry={3} fill={shade(color, 0.25)} opacity={0.7} />
    </g>
  );
}

/** 이웃이 두고 간 꽃 한 송이 */
function Flower({ kind, x, y }: { kind: string; x: number; y: number }) {
  if (kind === "clover")
    return (
      <g>
        <ellipse cx={x} cy={y + 1} rx={6} ry={2.4} fill="rgba(40,30,20,.14)" />
        {[0, 120, 240].map((a) => (
          <circle key={a} cx={x + Math.cos((a * Math.PI) / 180) * 2.6} cy={y - 4 + Math.sin((a * Math.PI) / 180) * 1.6} r={2.4} fill="#6FB35A" stroke="#4C7A3C" strokeWidth={0.5} />
        ))}
        <line x1={x} y1={y} x2={x} y2={y - 3.5} stroke="#4C7A3C" strokeWidth={0.8} />
      </g>
    );
  const petal = kind === "tulip" ? "#F08BA0" : "#FFFFFF";
  return (
    <g>
      <ellipse cx={x} cy={y + 1} rx={6} ry={2.4} fill="rgba(40,30,20,.14)" />
      <line x1={x} y1={y} x2={x} y2={y - 7} stroke="#4C7A3C" strokeWidth={0.9} />
      <ellipse cx={x + 2.4} cy={y - 3.5} rx={2.2} ry={1} fill="#6E9E58" transform={`rotate(-30 ${x + 2.4} ${y - 3.5})`} />
      {kind === "tulip" ? (
        <path d={`M ${x - 3} ${y - 10} Q ${x - 3} ${y - 6.2} ${x} ${y - 6.2} Q ${x + 3} ${y - 6.2} ${x + 3} ${y - 10} L ${x + 1.5} ${y - 8.6} L ${x} ${y - 10.4} L ${x - 1.5} ${y - 8.6} Z`} fill={petal} stroke="#C9657A" strokeWidth={0.5} />
      ) : (
        <g>
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <ellipse key={a} cx={x + Math.cos((a * Math.PI) / 180) * 2.4} cy={y - 8 + Math.sin((a * Math.PI) / 180) * 1.5} rx={1.7} ry={1.1} fill={petal} stroke="#D8D4CC" strokeWidth={0.4} />
          ))}
          <circle cx={x} cy={y - 8} r={1.3} fill="#F2C230" />
        </g>
      )}
    </g>
  );
}

/**
 * 한 칸짜리 작은 물건(방석·간식 상자·스탠드·화분)의 보이지 않는 누르는 영역: 그 칸의 상자 윤곽, 높이는 적어도 0.6.
 * 넓은 가구(침대·소파)에는 붙이지 않는다 - 그 윤곽은 그림보다 훨씬 커서 뒤의 물건을 누르는 손가락을 가로챈다.
 */
/** 실루엣을 그릴지 프레임마다 본다: 그 사람의 지금 몸 범위가 가린 물건의 윤곽과 겹칠 때만 그린다(src/room/ghosts.ts 의 bodyBox) */
const GhostGate = memo(function GhostGate({ stage, id, hull, children }: { stage: Stage; id: string; hull: Pt[]; children: ReactNode }) {
  const sub = useCallback((cb: () => void) => stage.subscribe(id, cb), [stage, id]);
  const get = useCallback(() => {
    const v = stage.view(id);
    return Boolean(v && touches(bodyBox(v), hull));
  }, [stage, id, hull]);
  return useSyncExternalStore(sub, get) ? <g>{children}</g> : null;
});

function HitBox({ itemKey, area }: { itemKey: string; area?: Rect }) {
  const def = itemDef(itemKey);
  if (!def || def.kind === "wall" || def.under || def.w * def.d !== 1) return null;
  const h = Math.max(def.h, 0.6);
  // 가구 위의 소품은 받침만큼만(칸 전체면 가구 윗면을 덮어 가구를 누르기 어렵다)
  const [x0, y0, x1, y1] = area ?? [0, 0, def.w, def.d];
  return <polygon points={pts([[x0, y0, h], [x1, y0, h], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y1, h]])} fill="transparent" />;
}

function Cobweb() {
  const [cx, cy] = proj(0, 0, WALL_H);
  const r = 22;
  return (
    <g stroke="rgba(120,120,120,.55)" strokeWidth={0.6} fill="none" pointerEvents="none">
      {[200, 235, 270, 305, 340].map((a) => (
        <line key={a} x1={cx} y1={cy} x2={cx + Math.cos((a * Math.PI) / 180) * r} y2={cy - Math.sin((a * Math.PI) / 180) * r * 0.9} />
      ))}
      <path d={`M ${cx - 14} ${cy + 6} Q ${cx} ${cy + 12} ${cx + 14} ${cy + 6}`} />
      <path d={`M ${cx - 8} ${cy + 3} Q ${cx} ${cy + 7} ${cx + 8} ${cy + 3}`} />
      <path d={`M ${cx - 20} ${cy + 9} Q ${cx} ${cy + 18} ${cx + 20} ${cy + 9}`} />
    </g>
  );
}

function Wallpaper({ id, kind, ink }: { id: string; kind: string; ink: string }) {
  switch (kind) {
    case "paper_stripe":
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={0.5} height={1}>
          <rect x={0} y={0} width={0.2} height={1} fill={ink} />
        </pattern>
      );
    case "paper_dot":
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={0.42} height={0.42}>
          <circle cx={0.1} cy={0.1} r={0.05} fill={ink} />
          <circle cx={0.31} cy={0.31} r={0.05} fill={ink} />
        </pattern>
      );
    case "paper_check":
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={0.5} height={0.5}>
          <rect x={0} y={0} width={0.5} height={0.09} fill={ink} opacity={0.8} />
          <rect x={0} y={0} width={0.09} height={0.5} fill={ink} opacity={0.8} />
        </pattern>
      );
    case "paper_wood":
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={0.46} height={WALL_H}>
          <rect x={0} y={0} width={0.025} height={WALL_H} fill={ink} />
        </pattern>
      );
    case "paper_star":
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={1.1} height={0.9}>
          <circle cx={0.2} cy={0.2} r={0.03} fill={ink} />
          <circle cx={0.75} cy={0.55} r={0.022} fill={ink} />
          <circle cx={0.45} cy={0.8} r={0.018} fill={ink} />
        </pattern>
      );
    default:
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={1} height={1}>
          <rect width={0} height={0} />
        </pattern>
      );
  }
}

function FloorPattern({ id, kind, ink }: { id: string; kind: string; ink: string }) {
  switch (kind) {
    case "floor_tile":
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={1} height={1}>
          <rect x={0} y={0} width={1} height={0.03} fill={ink} />
          <rect x={0} y={0} width={0.03} height={1} fill={ink} />
        </pattern>
      );
    case "floor_carpet":
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={0.25} height={0.25}>
          <circle cx={0.06} cy={0.06} r={0.025} fill={ink} />
          <circle cx={0.19} cy={0.17} r={0.02} fill={ink} />
        </pattern>
      );
    case "floor_herring":
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={0.7} height={0.7}>
          <path d="M 0 0.35 L 0.35 0 M 0.35 0.7 L 0.7 0.35 M 0 0.35 L 0.35 0.7 M 0.35 0 L 0.7 0.35" stroke={ink} strokeWidth={0.03} />
        </pattern>
      );
    case "floor_grass":
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={0.5} height={0.5}>
          <path d="M 0.1 0.3 l 0.03 -0.12 M 0.3 0.15 l 0.02 -0.1 M 0.4 0.42 l 0.03 -0.11" stroke={ink} strokeWidth={0.03} strokeLinecap="round" />
        </pattern>
      );
    default:
      return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={2} height={0.5}>
          <rect x={0} y={0} width={2} height={0.025} fill={ink} />
          <rect x={0.7} y={0} width={0.025} height={0.5} fill={ink} opacity={0.7} />
        </pattern>
      );
  }
}
