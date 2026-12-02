// 손으로 시키지 않을 때 사람이 스스로 지내는 법. 같은 둥지·같은 사람·같은 때면 어느 창에서 계산해도 같은 일을 고른다:
// 시간을 SLOT 칸으로 나누고, 칸마다 (둥지, 사람, 칸 번호)로 씨앗을 뿌린 난수로 할 일을 뽑는다. 그래서 둘이 각자의 폰으로
// 봐도, 나중에 들어온 이웃이 봐도 같은 장면이다. 서버는 이 계산을 하지 않는다(움직임은 화면만의 것).
//
// 할 일은 시각(밤에는 잠, 끼니때는 밥), 이어 하기(자던 사람은 계속 잔다), 짝(상대가 소파 한쪽에 앉았으면 다른 쪽에),
// 기다림(며칠째 둥지에 오지 않은 사람은 창가에서 기다린다)으로 무게를 준다. 둘이 쓰는 침대에서는 저마다 제 자리에 눕는다.
// 한 칸 안에서 사람들은 서로 다른 곳에 있다: 앞사람이 고른 자리와 선 칸(그 둘레, spots.ts 의 Place), 그리고 손으로 시킨
// 계획(held - 그 칸이 시작할 때 이어지고 있던 계획)이 차지한 곳은 고르지 않는다.

import { seeded } from "../../shared/rules";
import type { Pt } from "./path";
import { route } from "./path";
import { cellsAround, placeOfPoint, placeOfSpot, spotKey, type Activity, type Place, type Spot, type World } from "./spots";

/** 할 일 하나의 길이 */
export const SLOT = 20_000;
/**
 * 이어 하기는 BLOCK 칸 묶음 안에서만 따진다(묶음의 첫 칸은 앞 칸을 보지 않는다). 그래야 언제 계산을 시작한 창이든
 * 같은 칸에 같은 답을 낸다. 자리(어디서 출발하나)는 묶음을 넘어서도 앞 칸의 답을 따른다.
 */
const BLOCK = 6;

export interface Mind {
  /** 자리를 하나 고르거나(spot), 빈 칸에 서거나(cell) */
  spot: Spot | null;
  cell: Pt | null;
  act: Activity | "wander" | "idle" | "wait" | "nap";
}

export interface Who {
  id: string;
  /** 이웃(손님)은 잠·옷장·요리·물 주기를 하지 않는다 */
  guest: boolean;
  /** 며칠째 둥지에 오지 않았다: 창가에서 기다린다 */
  waiting: boolean;
  /** 지금 들어와 있다: 그 사람이 보는 동안 그 사람의 캐릭터는 자러 가지 않는다 */
  awake?: boolean;
  /** 함께 키우는 동물: 자리에 앉지 않고 빈칸을 돌아다니다 밤이면 제집(캣타워·강아지 집) 앞에서 잔다 */
  pet?: "cat" | "dog";
}

const GUEST_SKIP = new Set<Activity>(["sleep", "dress", "water", "cook", "snack"]);

/** 한국 시각의 시(0~23) */
export const hourOf = (t: number) => new Date(t + 9 * 3_600_000).getUTCHours();

/** 밤잠: 이 시(한국 시각)부터 다음 날 SLEEP_TO 시 전까지는 대개 침대에서 잔다(들어와 있는 사람은 자러 가지 않는다). 안내 시트도 읽는다. */
export const SLEEP_FROM = 23;
export const SLEEP_TO = 7;

function weight(act: Activity, h: number, thirsty: boolean): number {
  const night = h >= SLEEP_FROM || h < SLEEP_TO;
  const meal = h === 7 || h === 8 || h === 12 || h === 18 || h === 19;
  switch (act) {
    case "sleep":
      return night ? 40 : h >= 13 && h < 16 ? 0.5 : 0.06;
    case "eat":
      return meal ? 6 : 0.5;
    case "snack":
      return meal ? 3 : 0.7;
    case "cook":
      return meal ? 2.5 : 0.3;
    case "water":
      return thirsty ? 5 : 0.25;
    case "watch":
      return h >= 19 && h < 23 ? 2.6 : 0.8;
    case "read":
      return 1.2;
    case "sit":
      return 1.3;
    case "play":
      return 0.9;
    case "dance":
      return 0.5;
    case "look":
      return 0.9;
    case "admire":
      return 0.7;
    case "pet":
      return 0.9;
    case "dress":
      return 0.2;
    case "stretch":
      return h >= 6 && h < 10 ? 2.5 : 0.4;
  }
}

function pick<T>(rnd: () => number, list: { w: number; v: T }[]): T | null {
  const total = list.reduce((s, x) => s + x.w, 0);
  if (total <= 0) return null;
  let r = rnd() * total;
  for (const x of list) {
    if (r < x.w) return x.v;
    r -= x.w;
  }
  return list[list.length - 1].v;
}

/** 고른 일이 차지하는 곳: 물건 위 자리면 그 자리만, 서는 일이면 선 칸들도(spots.ts 의 Place) */
export const placeOfMind = (m: Mind): Place => (m.spot ? placeOfSpot(m.spot) : m.cell ? placeOfPoint(m.cell) : { spots: [], cells: [] });

export class Brain {
  private memo = new Map<number, Map<string, Mind>>();

  constructor(
    readonly homeId: string,
    readonly world: World,
    readonly who: Who[],
    /** 물이 모자란 화분(물건 id) */
    readonly thirsty: Set<string>,
    /**
     * 그 칸이 시작할 때 손으로 시킨 계획이 이어지고 있는 사람들과 그 계획의 자리(src/life/stage.ts 의 heldAt): 그 사람은
     * 스스로 고르지 않고 그 자리에 있는 것으로 치고, 다른 사람은 그 곳을 피한다. 어느 창이든 받은 계획이 같으면 답이 같다.
     */
    readonly held: (n: number) => Map<string, Mind> = () => new Map(),
  ) {}

  /** 칸 n 부터의 답을 잊는다(새 계획이 그 칸부터 자리를 차지한다) */
  forget(from: number) {
    for (const n of [...this.memo.keys()]) if (n >= from) this.memo.delete(n);
  }

  /** 그 칸에서 그 사람이 고른 일 */
  mind(id: string, slot: number): Mind | null {
    return this.slot(slot).get(id) ?? null;
  }

  /** 그 칸의 모두가 고른 일(먼저 들어온 사람부터: 나중 사람은 앞사람이 고른 자리를 피하거나 짝 자리에 앉는다) */
  private slot(n: number): Map<string, Mind> {
    const had = this.memo.get(n);
    if (had) return had;
    const prev = ((n % BLOCK) + BLOCK) % BLOCK === 0 ? null : this.slot(n - 1);
    const out = new Map<string, Mind>();
    const taken = new Map<string, string>();
    const cells = new Set<string>();
    const hold = (id: string, m: Mind) => {
      const c = placeOfMind(m);
      for (const k of c.spots) taken.set(k, id);
      for (const k of c.cells) cells.add(k);
    };
    // 손으로 시킨 계획이 이어지는 사람이 먼저 그 자리를 차지한다(동물은 칸을 나누지 않는다)
    const held = this.held(n);
    for (const w of this.who) {
      const m = w.pet ? undefined : held.get(w.id);
      if (!m) continue;
      out.set(w.id, m);
      hold(w.id, m);
    }
    for (const w of this.who) {
      if (out.has(w.id)) continue;
      const m = this.choose(w, n, prev?.get(w.id) ?? null, taken, out, cells);
      out.set(w.id, m);
      if (!w.pet) hold(w.id, m);
    }
    this.memo.set(n, out);
    if (this.memo.size > 64) this.memo.delete(this.memo.keys().next().value!);
    return out;
  }

  /** 둘이 쓰는 침대의 제 자리: 먼저 들어온 사람이 첫 자리. 칸마다 자리를 새로 고르면 밤새 서로 자리를 바꾸며 일어난다. */
  private ownBed(w: Who, s: Spot): "own" | "other" | null {
    if (s.act !== "sleep") return null;
    const beds = this.world.spots.filter((x) => x.item === s.item && x.act === "sleep");
    if (beds.length < 2) return null;
    const people = this.who.filter((x) => !x.guest && !x.pet);
    const me = people.findIndex((x) => x.id === w.id);
    if (me < 0) return null;
    return beds[me % beds.length] === s ? "own" : "other";
  }

  private choose(w: Who, n: number, prev: Mind | null, taken: Map<string, string>, others: Map<string, Mind>, cells: Set<string>): Mind {
    const rnd = seeded(`${this.homeId}:${w.id}:${n}`);
    const h = hourOf(n * SLOT);
    if (w.pet) return this.petMind(w.pet, rnd, h, prev, others);
    const options: { w: number; v: Mind }[] = [];
    // 짝: 먼저 고른 둘 중 한 사람이 짝 자리가 있는 곳에 갔으면
    const partnerSpots = new Set<string>();
    for (const m of others.values()) if (m.spot?.pair !== undefined) partnerSpots.add(`${m.spot.item}:${m.spot.pair}`);
    for (const s of this.world.spots) {
      if (w.guest && GUEST_SKIP.has(s.act)) continue;
      if (w.awake && s.act === "sleep") continue;
      const key = spotKey(s);
      if (taken.has(key)) continue;
      // 물건 앞에 서서 하는 일은 그 칸에 다른 사람이 서 있으면 못 한다
      if (!s.inside && cellsAround(s.at).some((c) => cells.has(c))) continue;
      let wt = weight(s.act, h, this.thirsty.has(s.item));
      // 둘이 쓰는 침대: 제 자리가 비어 있으면 그 자리에만 눕는다(침대 하나에 자러 갈 무게는 그대로, 제 자리에 모은다)
      const bed = this.ownBed(w, s);
      if (bed) {
        const mine = this.world.spots.filter((x) => x.item === s.item && x.act === "sleep").find((x) => this.ownBed(w, x) === "own");
        const mineFree = mine && !taken.has(spotKey(mine));
        if (bed === "other" && mineFree) continue;
        if (bed === "own") wt *= this.world.spots.filter((x) => x.item === s.item && x.act === "sleep").length;
      }
      if (prev?.spot && spotKey(prev.spot) === key) wt *= s.act === "sleep" && wt > 1 ? 10 : 1.8;
      if (partnerSpots.has(key)) wt *= 6;
      if (w.waiting) wt *= s.act === "look" && s.key.includes("window") ? 30 : 0.25;
      if (wt > 0) options.push({ w: wt, v: { spot: s, cell: null, act: s.act } });
    }
    // 빈칸 거닐기: 다른 사람이 선 칸은 빼고
    const all = this.freeCells();
    const open = all.filter((c) => !cells.has(`${Math.floor(c.x)},${Math.floor(c.y)}`));
    if (open.length) {
      const cell = open[Math.floor(rnd() * open.length)];
      options.push({ w: w.waiting ? 0.6 : 1.6, v: { spot: null, cell, act: w.waiting ? "wait" : "wander" } });
    }
    if (prev && !prev.spot && prev.cell && !cellsAround(prev.cell).some((c) => cells.has(c)))
      options.push({ w: 0.7, v: { spot: null, cell: prev.cell, act: w.waiting ? "wait" : "idle" } });
    return pick(rnd, options) ?? { spot: null, cell: open[0] ?? all[0] ?? { x: 0.5, y: 0.5 }, act: "idle" };
  }

  /** 동물: 밤(밤 10시~아침 7시)과 낮잠 때는 제집 앞 칸에서 자고, 아니면 빈칸을 돌아다니거나 가끔 사람 곁에 간다 */
  private petMind(kind: "cat" | "dog", rnd: () => number, h: number, prev: Mind | null, others: Map<string, Mind>): Mind {
    const cells = this.freeCells();
    const fallback = cells[0] ?? { x: 0.5, y: 0.5 };
    const nest = this.world.items.find((i) => i.key === (kind === "cat" ? "cat_tower" : "dog_house"));
    const night = h >= 22 || h < 7;
    if (nest && (night || (h >= 13 && h < 15 && rnd() < 0.5))) {
      const d = (c: Pt) => Math.hypot(c.x - nest.x - 0.5, c.y - nest.y - 0.5);
      const near = cells.reduce((best, c) => (d(c) < d(best) ? c : best), fallback);
      return { spot: null, cell: near, act: "nap" };
    }
    if (night && prev?.act === "nap" && prev.cell) return prev;
    const r = rnd();
    if (r < 0.25) {
      // 사람 곁: 누군가 서거나 앉으려는 자리 옆 빈칸
      const people = [...others.values()].map((m) => standOf(m)).filter(Boolean) as Pt[];
      const target = people[Math.floor(rnd() * people.length)];
      if (target) {
        const near = cells.filter((c) => Math.hypot(c.x - target.x, c.y - target.y) < 1.6 && Math.hypot(c.x - target.x, c.y - target.y) > 0.4);
        if (near.length) return { spot: null, cell: near[Math.floor(rnd() * near.length)], act: "wander" };
      }
    }
    if (r < 0.45 && prev?.cell) return { spot: null, cell: prev.cell, act: night ? "nap" : "idle" };
    return { spot: null, cell: cells[Math.floor(rnd() * cells.length)] ?? fallback, act: night ? "nap" : "wander" };
  }

  private cellsCache: Pt[] | null = null;

  /** 걸을 수 있는 칸의 가운데들 */
  freeCells(): Pt[] {
    if (this.cellsCache) return this.cellsCache;
    const out: Pt[] = [];
    const n = this.world.size;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (this.world.walkable(x, y)) out.push({ x: x + 0.5, y: y + 0.5 });
    // 벽에 바짝 붙은 칸보다 방 가운데 쪽을 조금 더(같은 칸을 두 번 넣는다)
    const inner = out.filter((p) => p.x > 1 && p.y > 1);
    this.cellsCache = [...out, ...inner];
    return this.cellsCache;
  }
}

/** 고른 일의 서는 점: 자리 안이면 들어가기 전 점(from), 밖이면 그 자리 */
export const standOf = (m: Mind): Pt | null => (m.spot ? (m.spot.inside ? m.spot.from : m.spot.at) : m.cell);

/** a 에서 b 로 가는 길이 있나(자리를 고를 때 막힌 자리를 거른다) */
export const reachable = (world: World, a: Pt, b: Pt) => route(world, a, b) !== null;
