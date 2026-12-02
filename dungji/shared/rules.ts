// 둥지의 규칙: 먼지가 쌓이는 속도, 화분과 물고기가 자라는 방식, 꽃잎을 주고받는 값.
// 모두 순수 함수라 서버와 시험이 같은 계산을 쓴다.

import { ITEMS, itemDef, type ItemDef, type PlantDef } from "./catalog";
import { inside, proj } from "./iso";
import { BASES, CEILING, EDGE_SLACK, TOPS, type Rect } from "./tops";

export const HOUR = 3_600_000;

/** 세 시간마다 먼지 하나가 생긴다. 열두 개가 넘으면 더 쌓이지 않는다. */
export const DIRT_EVERY = 3 * HOUR;
export const DIRT_MAX = 12;
/** 이만큼 쌓이면 지저분한 방: 화분이 절반 속도로 자란다. */
export const MESSY_AT = 8;

export const START_COINS = 300;
export const STORAGE_BASE = 4;
export const STORAGE_MAX = 12;

export const REWARD = {
  attend: 20, // 그날 처음 들어왔을 때(한 사람마다)
  diary: 15, // 그날 처음 일기를 썼을 때(한 사람마다)
  clean: 3, // 우리 방 먼지 하나
  helpClean: 2, // 이웃 방 먼지 하나
  guestbook: 5, // 이웃 방명록 한 줄
  water: 2,
  feed: 1,
  scrub: 3,
} as const;

export const LIMIT = {
  helpClean: 3, // 한 이웃 방에서 하루에 치울 수 있는 먼지
  guestbook: 3, // 꽃잎을 받는 방명록, 하루에
} as const;

/** 창고를 한 칸 넓히는 값: 다섯째 칸 80, 여섯째 칸 160 … */
export const expandPrice = (slots: number) => 80 * (slots - 3);
export const sellPrice = (price: number) => Math.floor(price / 2);
export const cleanliness = (spots: number) => Math.max(0, Math.round(100 * (1 - spots / DIRT_MAX)));

/** 한국 시각으로 그날(YYYY-MM-DD) */
export const dayKey = (ms: number) => new Date(ms + 9 * HOUR).toISOString().slice(0, 10);

// ── 화분 ─────────────────────────────────────────────────────────

export interface PlantState {
  /** 0~100 */
  water: number;
  /** 물이 있는 동안 자란 시간(시간 단위) */
  growth: number;
  /** 물이 다 마른 때. 물이 있으면 null */
  dryAt: number | null;
  /** 이 값을 계산한 때 */
  t: number;
}

export const newPlant = (now: number, def: PlantDef, stage = 0): PlantState => ({
  water: 100,
  growth: def.stages[stage] ?? 0,
  dryAt: null,
  t: now,
});

/** now 까지 시간을 흘려 보낸 화분. 물이 있는 동안만 자라고, 방이 지저분하면 절반 속도다. */
export function tickPlant(def: PlantDef, s: PlantState, now: number, messy: boolean): PlantState {
  const hours = Math.max(0, (now - s.t) / HOUR);
  if (hours === 0) return s;
  const rate = 100 / def.waterHours; // 시간당 마르는 양
  const wetHours = Math.min(hours, s.water / rate);
  const water = Math.max(0, s.water - hours * rate);
  const grown = wetHours * (messy ? 0.5 : 1);
  const top = def.stages[def.stages.length - 1];
  return {
    water: round2(water),
    growth: round2(Math.min(top, s.growth + grown)),
    dryAt: water > 0 ? null : (s.dryAt ?? s.t + wetHours * HOUR),
    t: now,
  };
}

export interface PlantView {
  water: number;
  stage: number;
  maxStage: number;
  ready: boolean;
  wilted: boolean;
  /** 다음 단계까지 남은 자람 시간(물이 있을 때) */
  nextHours: number | null;
  /** 물을 줄 수 있나(70 아래) */
  thirsty: boolean;
}

export function plantView(def: PlantDef, s: PlantState, now: number): PlantView {
  const stage = stageOf(def, s.growth);
  const maxStage = def.stages.length - 1;
  return {
    water: Math.round(s.water),
    stage,
    maxStage,
    ready: stage === maxStage,
    wilted: s.water <= 0 && s.dryAt !== null && now - s.dryAt >= 24 * HOUR,
    nextHours: stage === maxStage ? null : round2(def.stages[stage + 1] - s.growth),
    thirsty: s.water < 70,
  };
}

export function stageOf(def: PlantDef, growth: number) {
  let stage = 0;
  def.stages.forEach((need, i) => {
    if (growth >= need) stage = i;
  });
  return stage;
}

/** 다 자란 화분을 거두면 바로 전 단계로 돌아가 다시 핀다. */
export function harvestPlant(def: PlantDef, s: PlantState): PlantState {
  return { ...s, growth: def.stages[def.stages.length - 2] };
}

// ── 어항 ─────────────────────────────────────────────────────────

/** 물이 탁해지는 데 걸리는 시간, 배가 고파지는 데 걸리는 시간 */
export const TANK_DIRTY_HOURS = 96;
export const FISH_HUNGRY_HOURS = 24;
/** 이만큼 자라면 어른 물고기 */
export const FISH_ADULT = 72;

export interface TankState {
  /** 0~100, 물의 맑기 */
  clarity: number;
  t: number;
}

export interface FishState {
  /** 0~100, 배부름 */
  hunger: number;
  growth: number;
  /** 배가 완전히 고파진 때 */
  hungryAt: number | null;
  t: number;
}

const CLARITY_RATE = 100 / TANK_DIRTY_HOURS;
const HUNGER_RATE = 100 / FISH_HUNGRY_HOURS;
/** 물이 이 아래로 탁하면 물고기가 자라지 않는다. */
const CLEAR_ENOUGH = 20;

export function tickTank(s: TankState, now: number): TankState {
  const hours = Math.max(0, (now - s.t) / HOUR);
  return { clarity: round2(Math.max(0, s.clarity - hours * CLARITY_RATE)), t: now };
}

/** 물고기는 배가 고프지 않고 물이 맑은 동안 자란다. tank 는 tickTank 하기 전(같은 t)의 어항. */
export function tickFish(f: FishState, tankBefore: TankState, now: number): FishState {
  const hours = Math.max(0, (now - f.t) / HOUR);
  if (hours === 0) return f;
  // 어항의 시각이 물고기와 다를 수 있다: 물고기의 시각에서 어항의 맑기를 다시 잰다.
  const clarityAtStart = Math.max(0, tankBefore.clarity - Math.max(0, (f.t - tankBefore.t) / HOUR) * CLARITY_RATE);
  const fedHours = Math.min(hours, f.hunger / HUNGER_RATE);
  const clearHours = Math.max(0, (clarityAtStart - CLEAR_ENOUGH) / CLARITY_RATE);
  const hunger = Math.max(0, f.hunger - hours * HUNGER_RATE);
  return {
    hunger: round2(hunger),
    growth: round2(Math.min(FISH_ADULT, f.growth + Math.min(fedHours, clearHours))),
    hungryAt: hunger > 0 ? null : (f.hungryAt ?? f.t + fedHours * HOUR),
    t: now,
  };
}

export interface FishView {
  hunger: number;
  /** 0~1, 어른이 되기까지 */
  grown: number;
  adult: boolean;
  sick: boolean;
}

export function fishView(f: FishState, tank: TankState, now: number): FishView {
  const starving = f.hunger <= 0 && f.hungryAt !== null && now - f.hungryAt >= 12 * HOUR;
  return {
    hunger: Math.round(f.hunger),
    grown: round2(f.growth / FISH_ADULT),
    adult: f.growth >= FISH_ADULT,
    sick: starving || tank.clarity < 10,
  };
}

// ── 먼지 ─────────────────────────────────────────────────────────

export const DIRT_KINDS = ["dust", "crumbs", "stain", "tissue", "sock", "leaf"] as const;
export type DirtKind = (typeof DIRT_KINDS)[number];
const DIRT_WEIGHTS: [DirtKind, number][] = [
  ["dust", 35],
  ["crumbs", 20],
  ["stain", 15],
  ["tissue", 15],
  ["sock", 10],
  ["leaf", 5],
];

export const dirtSlot = (ms: number) => Math.floor(ms / DIRT_EVERY);

/** 문자열에서 만든 0~1 의 수. 같은 둥지·같은 시각이면 늘 같은 자리에 먼지가 생긴다(동시에 두 번 계산해도 하나). */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Spot {
  id: string;
  x: number;
  y: number;
  kind: DirtKind;
}

/**
 * lastSlot 다음부터 now 의 칸까지 생길 먼지. 이미 있는 먼지와 합쳐 DIRT_MAX 를 넘지 않는다.
 * 가구가 덮은 칸과 이미 먼지가 있는 칸은 피한다(빈 칸이 없으면 아무 칸).
 */
export function spawnDirt(
  homeId: string,
  lastSlot: number,
  now: number,
  existing: { x: number; y: number }[],
  room: Placed[],
  size: number,
): Spot[] {
  const current = dirtSlot(now);
  const capacity = Math.max(0, DIRT_MAX - existing.length);
  if (current <= lastSlot || capacity === 0) return [];
  const covered = coveredTiles(room);
  const taken = new Set(existing.map((s) => `${s.x},${s.y}`));
  // 키 큰 가구 바로 뒤 칸은 그림에 가려 누를 수 없다: 피한다.
  for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) if (occluded(room, x, y)) covered.add(`${x},${y}`);
  const out: Spot[] = [];
  // 오래 비운 방도 열두 개까지만: 가장 최근 칸들만 본다.
  const first = Math.max(lastSlot + 1, current - capacity + 1);
  for (let slot = first; slot <= current; slot++) {
    const rnd = seeded(`${homeId}:${slot}`);
    const free: [number, number][] = [];
    for (let x = 0; x < size; x++)
      for (let y = 0; y < size; y++) if (!covered.has(`${x},${y}`) && !taken.has(`${x},${y}`)) free.push([x, y]);
    const pool: [number, number][] = free.length ? free : [[Math.floor(rnd() * size), Math.floor(rnd() * size)]];
    const [x, y] = pool[Math.floor(rnd() * pool.length)];
    let pick = rnd() * 100;
    let kind: DirtKind = "dust";
    for (const [k, w] of DIRT_WEIGHTS) {
      if (pick < w) {
        kind = k;
        break;
      }
      pick -= w;
    }
    taken.add(`${x},${y}`);
    out.push({ id: `${homeId}-${slot}`, x, y, kind });
  }
  return out;
}

// ── 방 배치 ──────────────────────────────────────────────────────

export interface Placed {
  id: string;
  key: string;
  x: number;
  y: number;
  /** 돌린 정도: 위에서 보아 시계 반대 방향으로 90도씩(0~3, src/room/model.tsx) */
  turn: number;
  wall: "left" | "right" | null;
}

/** 돌린 물건이 차지하는 넓이: 90도·270도 돌리면 가로와 세로가 바뀐다. */
export function footprint(def: ItemDef, turn: number) {
  return turn % 2 ? { w: def.d, d: def.w } : { w: def.w, d: def.d };
}

/** 바닥을 덮은 칸들. 가구 위에 올린 소품은 바닥을 덮지 않는다(그 칸은 가구가 덮었다). ignore 는 옮기는 물건. */
function coveredTiles(room: Placed[], opts: { under?: boolean; ignore?: string } = {}) {
  const set = new Set<string>();
  for (const p of room) {
    if (p.id === opts.ignore) continue;
    const def = itemDef(p.key);
    if (!def || def.kind === "wall") continue;
    if (Boolean(def.under) !== Boolean(opts.under)) continue;
    if (baseOf(room, p)) continue;
    const { w, d } = footprint(def, p.turn);
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) set.add(`${p.x + i},${p.y + j}`);
  }
  return set;
}

/**
 * 바닥 물건을 size 칸 방의 (x, y) 에 놓을 수 있나. 러그는 러그끼리만, 가구는 가구끼리만 겹치면 안 된다.
 * 작은 소품은 윗면 가구의 칸에도 놓인다(그 위에 올린다, perchAt). floorOnly 면 바닥에만.
 * 가구를 옮길 때는 그 위의 소품이 따라가니(carried) 소품이 막지 않는다.
 */
export function fitsFloor(room: Placed[], size: number, def: ItemDef, x: number, y: number, turn: number, ignoreId?: string, opts: { floorOnly?: boolean } = {}) {
  const { w, d } = footprint(def, turn);
  if (x < 0 || y < 0 || x + w > size || y + d > size) return false;
  const covered = coveredTiles(room, { under: def.under, ignore: ignoreId });
  let free = true;
  for (let i = 0; i < w && free; i++) for (let j = 0; j < d && free; j++) if (covered.has(`${x + i},${y + j}`)) free = false;
  if (free) return true;
  if (opts.floorOnly || def.under) return false;
  return perchAt(room.filter((p) => p.id !== ignoreId), def.key, x, y, turn) !== null;
}

/**
 * 꾸미기의 돌리기: dir 쪽(1 이면 위에서 보아 시계 반대, -1 이면 시계 방향)으로 90도. 그 자리에서 가로·세로가 바뀌어
 * 다른 물건과 겹치면 반 바퀴를 돌린다(넓이가 같아 늘 들어간다). 돌린 뒤의 정도와, 반 바퀴로 대신했는지.
 */
export function nextTurn(room: Placed[], size: number, def: ItemDef, p: Placed, dir: 1 | -1): { turn: number; half: boolean } {
  const quarter = (((p.turn + dir) % 4) + 4) % 4;
  if (fitsFloor(room, size, def, p.x, p.y, quarter, p.id)) return { turn: quarter, half: false };
  return { turn: (p.turn + 2) % 4, half: true };
}

/** 벽 물건을 size 칸 방의 그 벽 pos 에 놓을 수 있나. */
export function fitsWall(room: Placed[], size: number, def: ItemDef, wall: "left" | "right", pos: number, ignoreId?: string) {
  if (pos < 0 || pos + def.w > size) return false;
  for (const p of room) {
    if (p.id === ignoreId || p.wall !== wall) continue;
    const other = itemDef(p.key);
    if (!other) continue;
    if (pos < p.x + other.w && p.x < pos + def.w) return false;
  }
  return true;
}

// ── 가구 위 소품 ─────────────────────────────────────────────────

/** 가구 위에 올린 소품의 자리 */
export interface Perch {
  /** 올라앉은 가구 */
  on: string;
  /** 윗면 높이 */
  z: number;
  /** 받침 가운데(방 좌표) */
  at: [number, number];
  /** 소품 그림의 원점(방 좌표): 그림을 여기에 놓고 z 만큼 올린다 */
  origin: [number, number];
  /** 받침이 덮은 곳(가구 모형 좌표): 그 아래 작은 장식은 치운다 */
  cover: Rect;
  /** 소품이 놓인 칸의 윗면(방 좌표): 꾸미기에서 고른 자리 표시 */
  rect: Rect;
}

/** 모형 좌표 → 돌린 넓이 안의 좌표(src/room/model.tsx 의 turnPoint 와 같은 돌림) */
function turnPt(turn: number, w: number, d: number, x: number, y: number): [number, number] {
  switch (((turn % 4) + 4) % 4) {
    case 1:
      return [y, w - x];
    case 2:
      return [w - x, d - y];
    case 3:
      return [d - y, x];
    default:
      return [x, y];
  }
}

/** turnPt 를 되돌린다: 돌린 넓이 안의 좌표 → 모형 좌표 */
function unturnPt(turn: number, w: number, d: number, X: number, Y: number): [number, number] {
  switch (((turn % 4) + 4) % 4) {
    case 1:
      return [w - Y, X];
    case 2:
      return [w - X, d - Y];
    case 3:
      return [Y, d - X];
    default:
      return [X, Y];
  }
}

/** w×d 모형 안의 사각형을 돌린 넓이 안으로 */
function turnRect(r: Rect, turn: number, w = 1, d = 1): Rect {
  const a = turnPt(turn, w, d, r[0], r[1]);
  const b = turnPt(turn, w, d, r[2], r[3]);
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

const meets = (a: Rect, b: Rect) => a[0] < b[2] - 1e-6 && b[0] < a[2] - 1e-6 && a[1] < b[3] - 1e-6 && b[1] < a[3] - 1e-6;

/** 그 칸을 덮은 가구(소품·러그·벽 장식이 아닌 바닥 물건) */
function furnitureAt(room: Placed[], x: number, y: number, ignoreId?: string) {
  return room.find((f) => {
    if (f.id === ignoreId || f.wall || BASES[f.key]) return false;
    const def = itemDef(f.key);
    if (!def || def.kind === "wall" || def.under) return false;
    const { w, d } = footprint(def, f.turn);
    return x >= f.x && x < f.x + w && y >= f.y && y < f.y + d;
  });
}

/** p 가 올라앉은 가구: 소품이고, 그 칸을 다른 가구가 덮었으면 그 위에 있다(바닥 물건끼리는 겹치지 않는다) */
export function baseOf(room: Placed[], p: Placed): Placed | undefined {
  if (!BASES[p.key] || p.wall) return undefined;
  return furnitureAt(room, p.x, p.y, p.id);
}

/**
 * 소품(key)을 (x, y) 칸에 turn 으로 놓으면 올라앉는 자리. 그 칸이 윗면 가구의 칸이고, 다른 소품이 없고, 받침이 윗면에 들어가며
 * (가장자리 EDGE_SLACK 까지), 그려 둔 큰 것(busy)을 피할 수 있고, 꼭대기가 CEILING 아래여야 한다. 받침은 윗면 가운데에 두고,
 * 큰 것에 걸리면 가장 가까운 빈 곳으로 비킨다. room 에는 그 소품을 빼고 넘긴다. 놓을 수 없으면 null.
 * loose 면 이미 놓인 소품을 그릴 때다: 맞지 않아도 그 칸 윗면(없으면 가구 꼭대기)의 가운데에 둔다.
 */
export function perchAt(room: Placed[], key: string, x: number, y: number, turn: number, loose = false): Perch | null {
  const base = BASES[key];
  const def = itemDef(key);
  if (!base || !def || def.w !== 1 || def.d !== 1) return null;
  const f = furnitureAt(room, x, y);
  const fdef = f && itemDef(f.key);
  if (!f || !fdef) return null;
  if (!loose && room.some((p) => p.id !== f.id && p.x === x && p.y === y && !p.wall && BASES[p.key])) return null;
  const top = TOPS[f.key];
  const [mx, my] = unturnPt(f.turn, fdef.w, fdef.d, x - f.x + 0.5, y - f.y + 0.5);
  const cell = top?.cells.find((c) => c.x === Math.floor(mx) && c.y === Math.floor(my));
  if (!cell && !loose) return null;
  const z = cell?.z ?? fdef.h;
  const rect: Rect = cell?.rect ?? [Math.floor(mx), Math.floor(my), Math.floor(mx) + 1, Math.floor(my) + 1];
  if (!loose && z + def.h > CEILING) return null;
  // 받침을 가구 모형 쪽으로 돌린 크기
  const b = turnRect(base, turn - f.turn);
  const [bw, bd] = [b[2] - b[0], b[3] - b[1]];
  const span = (lo: number, hi: number, size: number) => [lo + size / 2 - EDGE_SLACK, hi - size / 2 + EDGE_SLACK] as const;
  const [x0, x1] = span(rect[0], rect[2], bw);
  const [y0, y1] = span(rect[1], rect[3], bd);
  const mid: [number, number] = [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2];
  const clear = (px: number, py: number) => !(top?.busy ?? []).some((r) => meets(r, [px - bw / 2, py - bd / 2, px + bw / 2, py + bd / 2]));
  let at: [number, number] | null = null;
  if (x0 <= x1 && y0 <= y1) {
    const c: [number, number] = [Math.min(Math.max(mid[0], x0), x1), Math.min(Math.max(mid[1], y0), y1)];
    if (clear(c[0], c[1])) at = c;
    else {
      // 가운데에서 가까운 빈 곳(0.02 칸 간격으로 찾는다)
      let best = Infinity;
      for (let px = x0; px <= x1 + 1e-9; px += 0.02)
        for (let py = y0; py <= y1 + 1e-9; py += 0.02) {
          const dist = Math.hypot(px - mid[0], py - mid[1]);
          if (dist < best && clear(px, py)) {
            best = dist;
            at = [px, py];
          }
        }
    }
  }
  if (!at) {
    if (!loose) return null;
    at = mid;
  }
  const room0 = turnPt(f.turn, fdef.w, fdef.d, at[0], at[1]);
  const placedAt: [number, number] = [f.x + room0[0], f.y + room0[1]];
  const own = turnRect(base, turn);
  const r = turnRect(rect, f.turn, fdef.w, fdef.d);
  return {
    on: f.id,
    z,
    at: placedAt,
    origin: [placedAt[0] - (own[0] + own[2]) / 2, placedAt[1] - (own[1] + own[3]) / 2],
    cover: [at[0] - bw / 2, at[1] - bd / 2, at[0] + bw / 2, at[1] + bd / 2],
    rect: [f.x + r[0], f.y + r[1], f.x + r[2], f.y + r[3]],
  };
}

/** 소품의 받침을 돌린 것(1×1 칸 안): 가구 위 소품을 누르는 곳 */
export function turnedBase(key: string, turn: number): Rect | null {
  const base = BASES[key];
  return base ? turnRect(base, turn) : null;
}

/** 방의 윗면 칸들(방 좌표의 칸과 높이): 소품을 끌 때 손가락 아래의 윗면을 찾는다 */
export function topCells(room: Placed[]): { on: string; x: number; y: number; z: number }[] {
  const out: { on: string; x: number; y: number; z: number }[] = [];
  for (const f of room) {
    const top = TOPS[f.key];
    const def = itemDef(f.key);
    if (!top || !def || f.wall) continue;
    for (const c of top.cells) {
      const [X, Y] = turnPt(f.turn, def.w, def.d, c.x + 0.5, c.y + 0.5);
      out.push({ on: f.id, x: f.x + Math.floor(X), y: f.y + Math.floor(Y), z: c.z });
    }
  }
  return out;
}

/** 방의 소품 가운데 가구 위에 있는 것들의 자리(id → 자리) */
export function perches(room: Placed[]): Map<string, Perch> {
  const out = new Map<string, Perch>();
  for (const p of room) {
    if (!baseOf(room, p)) continue;
    const perch = perchAt(
      room.filter((q) => q.id !== p.id),
      p.key,
      p.x,
      p.y,
      p.turn,
      true,
    );
    if (perch) out.set(p.id, perch);
  }
  return out;
}

/**
 * 가구 item 을 to 로 옮기거나 돌리면 그 위의 소품들이 갈 자리: 가구의 같은 칸에 남고, 가구를 돌린 만큼 같이 돌아간다.
 * 가구의 새 넓이는 바닥이 비어 있으니(fitsFloor) 따라간 소품도 늘 그 위에 있다.
 */
export function carried(room: Placed[], item: Placed, to: { x: number; y: number; turn: number }): { id: string; x: number; y: number; turn: number }[] {
  const def = itemDef(item.key);
  if (!def || item.wall || def.kind === "wall") return [];
  const out: { id: string; x: number; y: number; turn: number }[] = [];
  for (const p of room) {
    if (baseOf(room, p)?.id !== item.id) continue;
    const [mx, my] = unturnPt(item.turn, def.w, def.d, p.x - item.x + 0.5, p.y - item.y + 0.5);
    const [X, Y] = turnPt(to.turn, def.w, def.d, mx, my);
    out.push({ id: p.id, x: to.x + Math.floor(X), y: to.y + Math.floor(Y), turn: (((p.turn + to.turn - item.turn) % 4) + 4) % 4 });
  }
  return out;
}

/** 바닥 물건의 그림 윤곽(상자의 육각형). 가구 위의 소품은 윗면 높이(z)에서 시작한다. */
function silhouette(p: Placed, z = 0) {
  const def = itemDef(p.key)!;
  const { w, d } = footprint(def, p.turn);
  const h = z + Math.max(def.h, 0.05);
  return {
    box: { x: p.x, y: p.y, w, d },
    poly: [
      proj(p.x, p.y, h),
      proj(p.x + w, p.y, h),
      proj(p.x + w, p.y, z),
      proj(p.x + w, p.y + d, z),
      proj(p.x, p.y + d, z),
      proj(p.x, p.y + d, h),
    ] as [number, number][],
  };
}

const standing = (p: Placed) => {
  const def = itemDef(p.key);
  return Boolean(def && def.kind !== "wall" && !def.under);
};

type Box = { x: number; y: number; w: number; d: number };
/** 바닥 상자 b 가 f 의 뒤(그리는 순서로 먼저)에 있나: 겹치지 않는 두 물건은 x 나 y 로 갈린다 */
const behind = (b: Box, f: Box) => b.x + b.w <= f.x || b.y + b.d <= f.y;

/**
 * back 의 그림 가운데 얼마가 front 에 가려지나(0~1). front 가 앞(그리는 순서로 뒤)에 있을 때만 센다.
 * back 의 윤곽 안에 고르게 찍은 점들 가운데 front 의 윤곽 안에 드는 몫.
 */
export function coveredShare(front: Placed, back: Placed, zFront = 0, zBack = 0) {
  if (front.id === back.id || !standing(front) || !standing(back)) return 0;
  const f = silhouette(front, zFront);
  const b = silhouette(back, zBack);
  if (!behind(b.box, f.box)) return 0;
  const xs = b.poly.map((p) => p[0]);
  const ys = b.poly.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let mine = 0;
  let hidden = 0;
  for (let i = 1; i <= 5; i++)
    for (let j = 1; j <= 5; j++) {
      const x = x0 + ((x1 - x0) * i) / 6;
      const y = y0 + ((y1 - y0) * j) / 6;
      if (!inside(x, y, b.poly)) continue;
      mine++;
      if (inside(x, y, f.poly)) hidden++;
    }
  return mine ? hidden / mine : 0;
}

/**
 * 다각형 poly 안에 고르게 찍은 점(가로세로 16줄)이 모두 덮개들(covers) 가운데 하나 안에 드나: 그림이 다 가려졌나.
 * 점이 가장자리에서 1/32 안쪽부터라 그보다 가는 틈은 가려진 것으로 친다(손가락이 닿지 않는다).
 */
function allCovered(poly: [number, number][], covers: [number, number][][]) {
  if (!covers.length) return false;
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const N = 16;
  let mine = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const x = x0 + ((x1 - x0) * (i + 0.5)) / N;
      const y = y0 + ((y1 - y0) * (j + 0.5)) / N;
      if (!inside(x, y, poly)) continue;
      mine++;
      if (!covers.some((c) => inside(x, y, c))) return false;
    }
  return mine > 0;
}

/**
 * 화면이 위에 표시(눈)를 띄우는 물건들: 앞의 물건들(윤곽을 모두 합친 것)에 다 가려진 물건, 그 위에 선 것들에 다 덮인 러그.
 * 조금이라도 보이면 그곳을 누르면 되니 띄우지 않는다.
 */
export function hiddenItems(room: Placed[]) {
  const out = new Set<string>();
  const lift = perches(room);
  const shapes = new Map(room.filter(standing).map((p) => [p.id, silhouette(p, lift.get(p.id)?.z ?? 0)]));
  for (const back of room) {
    const def = itemDef(back.key);
    if (def?.under) {
      const { w, d } = footprint(def, back.turn);
      const flat = [proj(back.x, back.y, 0), proj(back.x + w, back.y, 0), proj(back.x + w, back.y + d, 0), proj(back.x, back.y + d, 0)] as [number, number][];
      if (allCovered(flat, [...shapes.values()].map((f) => f.poly))) out.add(back.id);
      continue;
    }
    const b = shapes.get(back.id);
    if (!b) continue;
    const fronts = [...shapes.entries()].filter(([id, f]) => id !== back.id && behind(b.box, f.box)).map(([, f]) => f.poly);
    if (allCovered(b.poly, fronts)) out.add(back.id);
  }
  return out;
}

/**
 * 새 물건을 둘 빈자리. 벽 쪽(뒤)부터 채우고, 키 큰 물건(옷장·책장·스탠드)은 벽에 붙이며,
 * 다른 물건을 가리거나 가려지는 자리는 피한다. 러그는 바닥 가운데로. 벽 장식은 오른쪽 벽부터.
 */
export function findSpot(room: Placed[], size: number, def: ItemDef): Omit<Placed, "id" | "key"> | null {
  if (def.kind === "wall") {
    for (const wall of ["right", "left"] as const)
      for (let pos = 0; pos + def.w <= size; pos++)
        if (fitsWall(room, size, def, wall, pos)) return { x: pos, y: 0, turn: 0, wall };
    return null;
  }
  let best: Omit<Placed, "id" | "key"> | null = null;
  let bestScore = Infinity;
  const lift = perches(room);
  for (let x = 0; x < size; x++)
    for (let y = 0; y < size; y++)
      // 새 물건은 앞모습이 보이게(0, 1) 놓는다.
      for (const turn of [0, 1]) {
        // 새 물건은 바닥에 둔다(가구 위에 올리는 것은 사람이 옮겨서)
        if (!fitsFloor(room, size, def, x, y, turn, undefined, { floorOnly: true })) continue;
        const { w, d } = footprint(def, turn);
        let score: number;
        if (def.under) score = Math.abs(x + w / 2 - size / 2) + Math.abs(y + d / 2 - size / 2);
        else {
          score = x + y;
          if (def.h >= 1.4 && x !== 0 && y !== 0) score += 20;
          // 조금이라도 가리거나 가려지는 자리는 그만큼 뒤로 미룬다(반쯤 가려지면 손가락이 앞의 가구를 누른다).
          const me: Placed = { id: "_new", key: def.key, x, y, turn, wall: null };
          // 돌봐야 하는 화분·어항을 가리는 것은 훨씬 더 미룬다(가려지면 물을 줄 수 없다).
          const care = (p: Placed) => (itemDef(p.key)?.kind === "plant" || itemDef(p.key)?.kind === "tank" ? 120 : 40);
          for (const p of room) {
            const z = lift.get(p.id)?.z ?? 0;
            score += care(p) * coveredShare(me, p, 0, z) + care(me) * coveredShare(p, me, z, 0);
          }
        }
        if (score < bestScore) {
          bestScore = score;
          best = { x, y, turn, wall: null };
        }
      }
  return best;
}

/**
 * (x, y) 칸의 먼지가 앞쪽 가구 그림에 가려지나. 칸 가운데 점이 가구 그림의 윤곽(상자의 육각형) 안에 들면 가려진 것.
 * 가구 바로 아래 칸은 여기서 세지 않는다(그 칸에는 아예 먼지가 생기지 않는다).
 */
export function occluded(room: Placed[], x: number, y: number) {
  const [cx, cy] = proj(x + 0.5, y + 0.5);
  const lift = perches(room);
  for (const p of room) {
    const def = itemDef(p.key);
    if (!def || def.kind === "wall" || def.under || def.h <= 0) continue;
    const { w, d } = footprint(def, p.turn);
    if (x >= p.x && x < p.x + w && y >= p.y && y < p.y + d) continue;
    // 가구 위의 소품은 윗면 높이에서 시작한다
    const z = lift.get(p.id)?.z ?? 0;
    const h = z + def.h;
    const poly: [number, number][] = [
      proj(p.x, p.y, h),
      proj(p.x + w, p.y, h),
      proj(p.x + w, p.y, z),
      proj(p.x + w, p.y + d, z),
      proj(p.x, p.y + d, z),
      proj(p.x, p.y + d, h),
    ];
    if (inside(cx, cy - 3, poly)) return true;
  }
  return false;
}

export const isGrowing = (key: string) => {
  const def = itemDef(key);
  return def?.kind === "plant" || def?.kind === "tank";
};

export const ITEM_KEYS = new Set(ITEMS.map((i) => i.key));

const round2 = (n: number) => Math.round(n * 100) / 100;
