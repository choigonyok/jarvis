// 방 안 사람들의 움직임: 지금 이 순간 누가 어디서 무엇을 하는지(CharView)를 시각으로 계산한다.
//
// 사람마다 한 '구간'(Leg)씩 산다: 어디서 출발해(앉아 있었으면 먼저 일어나), 길을 따라 걷고, 도착해 자리에 들어가
// 앉거나 서서 그 일을 한다. 구간은 둘 중 하나에서 온다.
//  - 손으로 시킨 계획(Plan): 사람이 바닥이나 물건을 눌렀다. 그 창이 실시간 통로로 보내고, 받은 창도 같은 길을 찾는다.
//  - 스스로 지내기(Brain): 시킨 것이 없으면 SLOT 칸마다 할 일을 고른다(src/life/brain.ts).
// 계획은 until 이 지난 다음 칸의 시작까지 이어지고, 그 뒤로는 계획이 끝난 자리에서 스스로 지내기가 이어 간다.
// 몸짓(안기, 하이파이브, 콕 찌르기, 손 흔들기, 동물 돌보기)은 그 위에 잠깐 겹친다.
//
// 화면은 한 프레임마다 view() 를 읽는다. 방(Room)은 사람이 앉은 물건이나 반 칸 자리가 바뀔 때만 다시 그린다(layout).
//
// 사람들은 겹치지 않는다: 다른 사람이 쓰거나 가는 자리, 서 있거나 가서 설 칸(spots.ts 의 Place)으로는 손으로 시키지 못하고
// (holder - 화면이 먼저 묻는다), 스스로 지내는 사람은 그 칸이 시작할 때 이어지는 계획의 자리를 피한다(heldAt → Brain).
// 둘이 거의 같이 같은 곳을 시켰으면 먼저 시킨 쪽이 든다(beaten).

import type { Emote, Plan } from "../../shared/api";
import { proj } from "../../shared/iso";
import { coupleLook, outfitNow, pairDone, type Look } from "../../shared/look";
import { Brain, placeOfMind, SLOT, standOf, type Mind } from "./brain";
import { DRAWN, type Bubble, type CareCond, type CharView, type PetLook, type Pose } from "./char";
import { along, lengthOf, route, type Pt } from "./path";
import { clash, placeOfPoint, placeOfSpot, spotKey, type Place, type Spot, type World } from "./spots";
import { preloadSprites, situationNow } from "./sprite";

export interface ActorSpec {
  id: string;
  name: string;
  look: Look;
  guest: boolean;
  /** 며칠째 둥지에 오지 않았다 */
  waiting: boolean;
  /** 지금 들어와 있다(자러 가지 않는다) */
  awake?: boolean;
  home?: string;
  slug?: string;
  /** 함께 키우는 동물(사람이 아니다): 종류와 옷 */
  pet?: PetLook;
  /** 둘의 캐릭터: 돌봄 상태(배고프면 밥그릇 말풍선, 시무룩하면 '…', 꼬질꼬질하면 날파리) */
  cond?: CareCond;
}

/** 걷는 빠르기(칸/초)와 자리에 들고 나는 시간(멀리서 들어가는 자리는 조금 더 걸린다) */
const SPEED = 1.5;
const STEP = 450;
const stepOf = (s: Spot) => Math.min(1100, Math.max(STEP, Math.hypot(s.at.x - s.from.x, s.at.y - s.from.y) * 520));
/** 몸짓의 길이 */
export const EMOTE_MS: Record<Emote, number> = { hug: 2400, five: 1300, poke: 1500, wave: 1800, heart: 2000, dance: 3200, hands: 7000, piggyback: 6500, lap: 8000, feed: 2600, wash: 2600, play: 2800 };

/** 캐릭터 돌보기: 나를 돌보면 그 자리에서, 상대를 돌보면 내 사람이 상대 곁에 가서. 받는 쪽은 도시락을 먹거나 거품에 싸이거나 신나서 뛴다. */
export const CARE_EMOTES = new Set<Emote>(["feed", "wash", "play"]);
/** 잠의 처음·끝을 셀 때 잇는 깬 틈(밤에도 잠깐씩 뒤척이다 다시 잔다), 앞뒤로 훑는 길이 */
const SLEEP_GAP = 5 * 60_000;
const SLEEP_LOOK = 16 * 3_600_000;
/** 사람마다 기억해 두는 계획 수(지난 칸들이 그때의 계획을 본다) */
const HISTORY = 6;

/** 둘이 하는 몸짓(산 둥지만): 시작한 때부터의 시각만으로 둘의 자리·자세가 정해진다 */
const MOTIONS = new Set<Emote>(["hands", "piggyback", "lap"]);
/** 몸짓 하나의 자리·자세(base 의 모양) */
type Body = { x: number; y: number; z: number; face: number; pose: Pose; bubble: Bubble | null; since: number; seated: boolean; lie?: number; tilt?: number };

interface Leg {
  key: string;
  start: number;
  /** 이 구간이 끝나는 때 */
  end: number;
  /** 출발할 때 앉아 있던 자리(먼저 일어난다) */
  fromSpot: Spot | null;
  path: Pt[];
  len: number;
  walkAt: number;
  arrive: number;
  spot: Spot | null;
  stand: Pt;
  /** 그대로 그 자리에서 이어 한다(자던 사람은 계속 잔다) */
  stay: boolean;
  act: string;
  /** 걷기를 마친 방향 */
  lastDir: number;
  /** 닿은 뒤 볼 쪽(물건 앞에 섰을 때 그 물건 쪽). 없으면 보는 사람 쪽으로 돌아선다 */
  faceTo?: number;
}

interface Shown {
  e: Emote;
  from: string;
  to?: string;
  at: number;
}

interface Actor {
  spec: ActorSpec;
  plan: Plan | null;
  /** 받은 계획들(시각 차례, 마지막이 plan): 지난 칸이 그때 이어지던 계획을 그대로 보게(heldAt) */
  history: Plan[];
  leg: Leg | null;
  /** 최근 구간 몇 개(몸짓 동안 멈춘 때와 지금을 번갈아 읽어도 길을 다시 찾지 않게) */
  legs: Map<string, Leg>;
  /** 처음 나타난 때·떠나는 때(흐리게) */
  appear: number;
  leave: number | null;
}

/** 각도 a 에서 b 로 가는 가장 짧은 차이 */
const turnTo = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => (k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k));
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** 정면(보는 사람 쪽) */
const FRONT = Math.PI / 4;
/**
 * 보는 사람에게서 멀어지는 쪽(등이 보이는 쪽)을 보나: 손그림 캐릭터가 뒷모습(1시·11시) 그림을 쓰는 방향과 같다
 * (src/life/sprite.tsx 의 dirOf - 앞모습은 (−π/4, 3π/4], 화면 오른쪽으로 똑바로 가는 −π/4 는 뒷모습)
 */
export function awayFromViewer(face: number) {
  const a = Math.atan2(Math.sin(face), Math.cos(face));
  return !(a > -Math.PI / 4 && a <= (3 * Math.PI) / 4);
}
/** 프레임마다 다시 그려야 하는 몸짓(크게 움직인다) */
const BUSY = new Set<Pose>(["walk", "happy", "dance", "wave", "hug", "five", "poked", "dress", "play", "eat", "water"]);

export interface Seat {
  id: string;
  spot: Spot;
}

export class Stage {
  world: World;
  brain: Brain;
  private actors = new Map<string, Actor>();
  private shown: Shown[] = [];
  private views = new Map<string, CharView>();
  /** 몸짓이 끝난 자리(이어 가기의 출발점) */
  private blendFrom = new Map<string, number>();
  private heldAt = new Map<string, { x: number; y: number; z: number }>();
  /** 사람마다 마지막으로 다시 그린 때 */
  private drawn = new Map<string, number>();
  private subs = new Map<string, Set<() => void>>();
  private layoutSubs = new Set<() => void>();
  private layoutKey = "";
  private layoutList: { id: string; x: number; y: number; seat: Spot | null }[] = [];
  private raf = 0;
  /** 서버 시각 - 이 기계의 시각 */
  offset = 0;
  party = false;

  constructor(
    readonly homeId: string,
    world: World,
    thirsty: Set<string>,
  ) {
    this.world = world;
    this.brain = new Brain(homeId, world, [], thirsty, this.held);
  }

  now() {
    return Date.now() + this.offset;
  }

  /** 방이 바뀌었다(물건을 옮겼다): 길과 자리를 새로 찾는다. */
  setWorld(world: World, thirsty: Set<string>) {
    this.world = world;
    this.brain = new Brain(this.homeId, world, this.brain.who, thirsty, this.held);
    for (const a of this.actors.values()) {
      a.leg = null;
      a.legs.clear();
    }
  }

  /** 방에 있는 사람들(둘과 놀러 온 이웃). 새로 온 이웃은 나타나고, 떠난 이웃은 흐려지며 사라진다. */
  setActors(specs: ActorSpec[]) {
    preloadSprites(specs.map((s) => s.look));
    const t = this.now();
    const ids = new Set(specs.map((s) => s.id));
    for (const s of specs) {
      const had = this.actors.get(s.id);
      if (had) {
        had.spec = s;
        had.leave = null;
      } else this.actors.set(s.id, { spec: s, plan: null, history: [], leg: null, legs: new Map(), appear: s.guest ? t : 0, leave: null });
    }
    for (const [id, a] of this.actors) if (!ids.has(id) && a.leave === null) a.leave = t;
    const who = specs.map((s) => ({ id: s.id, guest: s.guest, waiting: s.waiting, ...(s.awake ? { awake: true } : {}), ...(s.pet ? { pet: s.pet.kind } : {}) }));
    const same = JSON.stringify(who) === JSON.stringify(this.brain.who);
    if (!same) {
      this.brain = new Brain(this.homeId, this.world, who, this.brain.thirsty, this.held);
      for (const a of this.actors.values()) {
        a.legs.clear();
        if (!a.plan) a.leg = null;
      }
    }
  }

  /** 손으로 시킨 계획(이 창이나 다른 창에서) */
  applyPlan(plan: Plan) {
    const a = this.actors.get(plan.who);
    if (!a) return;
    if (a.plan && a.plan.at > plan.at) return;
    // 같은 계획을 다시 받았다(다시 이어질 때 받은 계획, 내가 보낸 계획의 메아리): 셈해 둔 것을 그대로 둔다
    if (a.plan && JSON.stringify(a.plan) === JSON.stringify(plan)) return;
    a.plan = plan;
    a.history = [...a.history.filter((p) => p.at < plan.at), plan].slice(-HISTORY);
    a.leg = null;
    a.legs.clear();
    // 이 계획이 차지하는 곳: 계획 다음 칸부터 다른 사람의 스스로 지내기가 피한다. 이미 셈해 둔 그 칸들의 답과 구간을 버린다
    // (지금 칸은 그대로 - 걷던 사람이 순간 이동하지 않게. 지금 칸에서는 화면이 holder 로 먼저 막는다).
    const from = Math.ceil(plan.at / SLOT);
    this.brain.forget(from);
    for (const [id, b] of this.actors) {
      if (id === plan.who) continue;
      for (const [key, leg] of b.legs) {
        if (!key.startsWith("ai:") || Number(key.slice(3)) < from) continue;
        b.legs.delete(key);
        if (b.leg === leg) b.leg = null;
      }
      // 같은 곳을 이 계획보다 늦게 시킨 사람은 그 구간을 다시 만든다(beaten 이 이 계획에 진다)
      if (b.plan && b.plan.at >= plan.at && (b.plan.at > plan.at || id > plan.who)) {
        b.leg = null;
        b.legs.clear();
      }
    }
  }

  /** 계획이 가려는 곳(스스로 지내기가 고른 일과 같은 꼴). 자리가 이제 없으면 null */
  private planMind(p: Plan): Mind | null {
    if ("item" in p.to) {
      const to = p.to;
      const spot = this.world.spots.find((s) => s.item === to.item && s.index === to.spot);
      return spot ? { spot, cell: null, act: spot.act } : null;
    }
    return { spot: null, cell: { x: p.to.x, y: p.to.y }, act: "idle" };
  }

  /** 칸 n 이 시작할 때 손으로 시킨 계획이 이어지고 있는 사람들과 그 계획의 자리(Brain 이 그 곳을 피한다) */
  private held = (n: number): Map<string, Mind> => {
    const t = n * SLOT;
    const out = new Map<string, Mind>();
    for (const [id, a] of this.actors) {
      if (a.spec.pet) continue;
      let p: Plan | undefined;
      for (const q of a.history) if (q.at <= t) p = q;
      if (!p || t >= Math.ceil(p.until / SLOT) * SLOT) continue;
      out.set(id, this.planTarget(p));
    }
    return out;
  };

  /**
   * 이 계획보다 먼저 시킨 다른 사람의 계획이 같은 곳을 차지하고 있나(둘이 거의 같이 같은 자리를 눌렀다 - 서로의 계획이
   * 오가기 전이라 둘 다 비어 있는 줄 알았다). 그러면 늦은 계획은 그 곳에 들지 않는다. 같은 때면 id 가 작은 쪽이 먼저.
   */
  private beaten(plan: Plan): boolean {
    const mine = this.planMind(plan);
    if (!mine) return false;
    const want = placeOfMind(mine);
    for (const [id, b] of this.actors) {
      const p = b.plan;
      if (id === plan.who || !p || b.spec.pet) continue;
      const first = p.at < plan.at || (p.at === plan.at && id < plan.who);
      if (!first || plan.at >= Math.ceil(p.until / SLOT) * SLOT) continue;
      const theirs = this.planMind(p);
      if (theirs && clash(want, placeOfMind(theirs))) return true;
    }
    return false;
  }

  applyEmote(m: { from: string; e: Emote; to?: string; at: number }) {
    this.shown = [...this.shown.filter((s) => this.now() - s.at < 10_000), { e: m.e, from: m.from, to: m.to, at: m.at }];
  }

  /**
   * 이 창의 사람에게 시킨다: 바닥의 점 to 로 가거나, 물건의 자리(spot)로 가서 그 일을 한다. 보낼 계획을 돌려준다
   * (갈 수 없으면 null).
   */
  command(id: string, to: { x: number; y: number; face?: number } | Spot, holdMs = 90_000): Plan | null {
    const a = this.actors.get(id);
    if (!a) return null;
    const t = this.now();
    const here = this.positionOf(id, t);
    if (!here) return null;
    if ("item" in to) {
      const target = to.inside ? to.from : to.at;
      if (!route(this.world, this.walkStart(id, t), target)) return null;
    } else if (!route(this.world, this.walkStart(id, t), to)) return null;
    const plan: Plan = {
      who: id,
      from: [Math.round(here.x * 100) / 100, Math.round(here.y * 100) / 100],
      to:
        "item" in to
          ? { item: to.item, spot: to.index }
          : { x: Math.round(to.x * 100) / 100, y: Math.round(to.y * 100) / 100, ...(to.face !== undefined ? { face: Math.round(to.face * 1000) / 1000 } : {}) },
      at: t,
      until: t + (("item" in to && to.act === "sleep") ? 10 * 60_000 : holdMs),
    };
    this.applyPlan(plan);
    return plan;
  }

  /** 지금 그 사람이 선 자리(앉아 있으면 앉은 자리) */
  positionOf(id: string, t = this.now()): Pt | null {
    const v = this.views.get(id) ?? this.compute(id, t);
    return v ? { x: v.x, y: v.y } : null;
  }

  /** 그 사람에게 손으로 시킨 마지막 계획의 때(시킨 것이 바뀌었나 볼 때) */
  planAt(id: string): number | null {
    return this.actors.get(id)?.plan?.at ?? null;
  }

  /** 지금 구간에서 걸어가 닿는 때(서버 시각) */
  arrivalOf(id: string): number | null {
    const a = this.actors.get(id);
    if (!a) return null;
    const leg = this.legFor(a, this.now());
    return leg.arrive;
  }

  /** 그 사람이 t 에 있을 자리(손으로 새로 시키지 않는다면). 다가가 안을 때 상대가 어디 있을지 미리 본다. */
  futureOf(id: string, t: number): { x: number; y: number; seated: boolean } | null {
    const a = this.actors.get(id);
    if (!a) return null;
    const b = this.base(a, t);
    return { x: b.x, y: b.y, seated: b.seated };
  }

  /** 지금 앉았거나 누운 자리 */
  seatOf(id: string): Spot | null {
    const a = this.actors.get(id);
    const leg = a?.leg;
    if (!leg || !leg.spot?.inside) return null;
    const t = this.now();
    return t >= leg.arrive || leg.stay ? leg.spot : null;
  }

  /** 걷기를 시작할 점: 앉아 있으면 일어선 자리 */
  walkStart(id: string, t = this.now()): Pt {
    const seat = this.seatOf(id);
    if (seat) return seat.from;
    return this.positionOf(id, t) ?? { x: 0.5, y: 0.5 };
  }

  /**
   * 그 사람이 지금 차지한 곳: 쓰거나 가는 자리, 서 있거나 가서 설 칸들. 자리에서 막 일어나는 중이면 그 자리도.
   * 동물과 떠나는 사람은 차지하지 않는다(동물은 사람 곁을 돌아다닌다).
   */
  placeOf(id: string, t = this.now()): Place | null {
    const a = this.actors.get(id);
    if (!a || a.spec.pet || a.leave !== null) return null;
    const leg = this.legFor(a, t);
    const p: Place = leg.spot ? placeOfSpot(leg.spot) : placeOfPoint(leg.stand);
    if (leg.fromSpot && t < leg.walkAt) p.spots.push(spotKey(leg.fromSpot));
    return p;
  }

  /** 그 자리나 바닥 점을 except 말고 다른 사람이 쓰거나 그리 가고 있으면 그 사람(손으로 시키기 전에 묻는다) */
  holder(to: Spot | Pt, except?: string): string | null {
    const want = "item" in to ? placeOfSpot(to) : placeOfPoint(to);
    for (const id of this.actors.keys()) {
      if (id === except) continue;
      const p = this.placeOf(id);
      if (p && clash(want, p)) return id;
    }
    return null;
  }

  /** 지금 구간의 곳에 닿았나(앉았거나 서 있다). 아직 걸어가는 중이면 false */
  arrived(id: string): boolean {
    const a = this.actors.get(id);
    if (!a) return false;
    return this.now() >= this.legFor(a, this.now()).arrive;
  }

  specOf(id: string) {
    return this.actors.get(id)?.spec ?? null;
  }

  ids() {
    return [...this.actors.keys()];
  }

  // ── 구간 ──

  private legFor(a: Actor, t: number): Leg {
    const plan = a.plan;
    let key: string;
    let make: () => Leg;
    if (plan && t >= plan.at && t < Math.ceil(plan.until / SLOT) * SLOT) {
      key = `plan:${plan.at}`;
      make = () => this.planLeg(a, plan, Math.ceil(plan.until / SLOT) * SLOT);
    } else {
      const n = Math.floor(t / SLOT);
      key = `ai:${n}`;
      make = () => this.aiLeg(a, n);
    }
    let leg = a.legs.get(key);
    if (!leg) {
      leg = make();
      a.legs.set(key, leg);
      if (a.legs.size > 4) a.legs.delete(a.legs.keys().next().value!);
    }
    return (a.leg = leg);
  }

  /** 자리 하나(또는 null)와 그 서는 점에서 출발해 mind 로 가는 구간 */
  private build(key: string, start: number, end: number, from: { spot: Spot | null; stand: Pt }, mind: Mind): Leg {
    const target = standOf(mind) ?? from.stand;
    const sameSpot = from.spot && mind.spot && spotKey(from.spot) === spotKey(mind.spot);
    if (sameSpot) {
      return { key, start, end, fromSpot: null, path: [from.stand], len: 0, walkAt: start, arrive: start, spot: mind.spot, stand: mind.spot!.at, stay: true, act: mind.act, lastDir: mind.spot!.face };
    }
    const out = from.spot?.inside ? from.spot.from : from.stand;
    const walkAt = from.spot?.inside ? start + stepOf(from.spot) : start;
    const path = route(this.world, out, target) ?? [out];
    const len = lengthOf(path);
    const reached = path.length > 1 || len === 0;
    const spot = reached && (path.length > 1 || Math.hypot(out.x - target.x, out.y - target.y) < 0.05) ? mind.spot : null;
    const last = path.length > 1 ? Math.atan2(path[path.length - 1].y - path[path.length - 2].y, path[path.length - 1].x - path[path.length - 2].x) : FRONT;
    return {
      key,
      start,
      end,
      fromSpot: from.spot?.inside ? from.spot : null,
      path,
      len,
      walkAt,
      arrive: walkAt + (len / SPEED) * 1000,
      spot,
      stand: path[path.length - 1],
      stay: false,
      act: spot ? mind.act : mind.act === "wait" || mind.act === "nap" ? mind.act : "idle",
      lastDir: last,
    };
  }

  /** 스스로 지내기의 n 번째 칸 */
  private aiLeg(a: Actor, n: number): Leg {
    const start = n * SLOT;
    const mind = this.brain.mind(a.spec.id, n) ?? { spot: null, cell: { x: 0.5, y: 0.5 }, act: "idle" as const };
    let from: { spot: Spot | null; stand: Pt };
    // 손으로 시킨 계획이 바로 앞 칸에서 끝났으면 그 자리에서
    const plan = a.plan;
    if (plan && Math.ceil(plan.until / SLOT) * SLOT === start) from = this.planEnd(plan);
    else {
      const prev = this.brain.mind(a.spec.id, n - 1);
      from = prev ? { spot: prev.spot, stand: prev.spot ? prev.spot.at : (prev.cell ?? mind.cell ?? { x: 0.5, y: 0.5 }) } : { spot: null, stand: standOf(mind) ?? { x: 0.5, y: 0.5 } };
      if (from.spot && !this.world.spots.some((s) => spotKey(s) === spotKey(from.spot!))) from = { spot: null, stand: from.stand };
    }
    return this.build(`ai:${n}`, start, start + SLOT, from, mind);
  }

  /** 계획을 시킬 때 앉아 있던 자리(출발점이 걸을 수 없는 칸이면 그 자리에서 일어난다) */
  private seatFrom(plan: Plan): Spot | null {
    const [x, y] = plan.from;
    if (this.world.walkable(Math.floor(x), Math.floor(y))) return null;
    return this.world.spots.find((s) => s.inside && Math.hypot(s.at.x - x, s.at.y - y) < 0.2) ?? null;
  }

  /**
   * 계획대로 가 있는 곳: 시킨 자리나 바닥 점. 먼저 시킨 사람이 그 곳에 들었으면(beaten) 시킬 때 있던 곳 그대로(앉아 있었으면
   * 그 자리). 시킨 자리가 이제 없으면 시킬 때 있던 곳.
   */
  private planTarget(plan: Plan): Mind {
    const seat = this.seatFrom(plan);
    const stay: Mind = seat ? { spot: seat, cell: null, act: seat.act } : { spot: null, cell: { x: plan.from[0], y: plan.from[1] }, act: "idle" };
    if (this.beaten(plan)) return stay;
    return this.planMind(plan) ?? stay;
  }

  /** 계획이 끝난 자리 */
  private planEnd(plan: Plan): { spot: Spot | null; stand: Pt } {
    const m = this.planTarget(plan);
    return m.spot ? { spot: m.spot, stand: m.spot.at } : { spot: null, stand: m.cell! };
  }

  private planLeg(a: Actor, plan: Plan, end: number): Leg {
    const from = { x: plan.from[0], y: plan.from[1] };
    const fromSpot = this.seatFrom(plan);
    const mind = this.planTarget(plan);
    void a;
    const leg = this.build(`plan:${plan.at}`, plan.at, end, { spot: fromSpot, stand: fromSpot ? fromSpot.at : from }, mind);
    // 물건 앞에 서라는 계획: 닿으면 그 물건 쪽을 본다(먼저 시킨 사람에게 져서 제자리에 있으면 그대로)
    if (!("item" in plan.to) && typeof plan.to.face === "number" && !leg.spot && mind.cell?.x === plan.to.x && mind.cell?.y === plan.to.y) leg.faceTo = plan.to.face;
    return leg;
  }

  // ── 그 순간의 모습 ──

  /** 몸짓을 빼고, 그 사람의 그때 모습 */
  private base(a: Actor, t: number) {
    const leg = this.legFor(a, t);
    let x: number;
    let y: number;
    let z = 0;
    let face: number;
    let pose: Pose = "stand";
    let bubble: Bubble | null = null;
    let since = t - leg.start;
    let seated = false;
    const spot = leg.spot;
    if (leg.stay && spot) {
      ({ x, y } = spot.at);
      z = spot.z;
      face = spot.face;
      pose = spot.pose;
      seated = spot.inside;
      since = t - leg.start + SLOT;
    } else if (leg.fromSpot && t < leg.walkAt) {
      const k = ease((t - leg.start) / stepOf(leg.fromSpot));
      const s = leg.fromSpot;
      x = lerp(s.at.x, s.from.x, k);
      y = lerp(s.at.y, s.from.y, k);
      z = lerp(s.z, 0, k);
      face = s.face + turnTo(s.face, Math.atan2(s.from.y - s.at.y, s.from.x - s.at.x)) * k;
      pose = "walk";
    } else if (t < leg.arrive) {
      const g = along(leg.path, ((t - leg.walkAt) / 1000) * SPEED);
      ({ x, y } = g.p);
      face = g.dir;
      pose = "walk";
      since = t - leg.walkAt;
    } else if (spot?.inside) {
      const k = ease((t - leg.arrive) / stepOf(spot));
      x = lerp(spot.from.x, spot.at.x, k);
      y = lerp(spot.from.y, spot.at.y, k);
      z = lerp(0, spot.z, k);
      const into = Math.atan2(spot.at.y - spot.from.y, spot.at.x - spot.from.x);
      face = k < 0.5 ? into : spot.face;
      pose = k < 1 ? "walk" : spot.pose;
      seated = k >= 1;
      since = t - leg.arrive;
    } else if (spot) {
      ({ x, y } = spot.at);
      face = spot.face;
      pose = spot.pose;
      since = t - leg.arrive;
    } else {
      ({ x, y } = leg.stand);
      if (leg.faceTo !== undefined) {
        // 물건 앞에 섰다: 그 물건 쪽으로 돌아선다
        face = leg.lastDir + turnTo(leg.lastDir, leg.faceTo) * ease((t - leg.arrive) / 300);
      } else {
        // 멈춰 서면 천천히 보는 사람 쪽으로 돌아선다(눈이 마주친다). 멀어지며(등을 보이며) 걷다 멈추면 그 쪽을 그대로 본다.
        const k = ease((t - leg.arrive - 600) / 900);
        face = awayFromViewer(leg.lastDir) ? leg.lastDir : leg.lastDir + turnTo(leg.lastDir, FRONT) * k;
      }
      pose = leg.act === "wait" ? "wait" : leg.act === "nap" ? "sleep" : "stand";
      since = t - leg.arrive;
    }
    if (spot && (seated || !spot.inside) && t >= leg.arrive) {
      if (spot.act === "sleep") bubble = "zz";
      else if (spot.bubble && since % 7000 < 2600) bubble = spot.bubble;
    }
    if (pose === "wait" && since % 6000 < 2400) bubble = "…";
    if (a.spec.pet && pose === "sleep" && !spot) bubble = since % 8000 < 3000 ? "zz" : null;
    if (a.spec.waiting && !spot && since % 9000 < 2600) bubble = "…";
    // 손으로 그린 침대의 자리는 누운 자세(기울기)도 그림대로
    const tilt = pose === "sleep" ? spot?.tilt : undefined;
    return { x, y, z, face, pose, bubble, since, seated: seated || pose === "sleep", ...(tilt !== undefined ? { tilt } : {}) };
  }

  private compute(id: string, t: number): CharView | null {
    const a = this.actors.get(id);
    if (!a) return null;
    let b: Body = this.base(a, t);
    // 몸짓: 그 사람은 몸짓을 시작한 자리에 멈춰 서서 상대를 본다. 앉거나 누워 있었으면 말풍선만.
    const em = this.emoteOf(id, t);
    const motion = em && MOTIONS.has(em.e) ? this.motionView(id, em, t) : null;
    let care: CharView["care"];
    if (motion) b = motion;
    else if (em && CARE_EMOTES.has(em.e) && id === (em.to ?? em.from)) {
      // 돌봄을 받는 캐릭터: 그 자리에서(앉거나 누워 있었으면 그대로) 도시락을 먹고 '냠', 씻고, 놀면 폴짝 뛰다 음표.
      // 상대가 돌봐 줬으면 그 사람을 본다.
      const held = this.base(a, em.at);
      const o = em.to && em.from !== id ? this.actors.get(em.from) : undefined;
      const theirs = o ? this.base(o, em.at) : null;
      const el = t - em.at;
      care = em.e as CharView["care"];
      const bubble: Bubble | null = em.e === "feed" && el > 700 ? "yum" : em.e === "play" && el > 1600 ? "note" : null;
      b = held.seated ? { ...held, since: b.since, bubble } : { ...held, pose: em.e === "play" ? "happy" : "stand", since: el, bubble };
      if (theirs && !held.seated) b.face = Math.atan2(theirs.y - b.y, theirs.x - b.x);
    } else if (em) {
      const held = this.base(a, em.at);
      const other = em.from === id ? em.to : em.from;
      const o = other ? this.actors.get(other) : undefined;
      const theirs = o ? this.base(o, em.at) : null;
      const mine = em.from === id;
      const caring = CARE_EMOTES.has(em.e);
      if (!held.seated) {
        b = { ...held, since: t - em.at, bubble: null };
        if (theirs) b.face = Math.atan2(theirs.y - b.y, theirs.x - b.x);
        b.pose = em.e === "hug" ? "hug" : em.e === "five" ? "five" : em.e === "poke" ? (mine ? "five" : "poked") : em.e === "wave" ? "wave" : em.e === "dance" ? "dance" : "happy";
        // 안기·하이파이브: 둘이 떨어져 있으면 처음 0.45초 동안 서로 다가간다(앉아 있는 쪽은 그대로, 다른 쪽이 다 간다).
        // 동물을 돌볼 때는 사람만 동물 곁으로 간다.
        if (theirs && (em.e === "hug" || em.e === "five" || (caring && mine))) {
          const dx = theirs.x - held.x;
          const dy = theirs.y - held.y;
          const d = Math.hypot(dx, dy);
          const gap = em.e === "hug" ? 0.5 : caring ? 0.7 : 0.62;
          if (d > gap) {
            const share = caring || theirs.seated ? 1 : 0.5;
            const go = (d - gap) * share;
            const to = { x: held.x + (dx / d) * go, y: held.y + (dy / d) * go };
            if (this.world.walkable(Math.floor(to.x), Math.floor(to.y))) {
              const k = ease((t - em.at) / 450);
              b.x = lerp(held.x, to.x, k);
              b.y = lerp(held.y, to.y, k);
              if (k < 1) b.pose = "walk";
            }
          }
        }
      } else b = { ...held, since: b.since };
      b.bubble = em.e === "poke" ? (mine ? null : "!") : em.e === "five" ? "star" : em.e === "wave" || caring ? null : "heart";
    } else {
      // 몸짓이 막 끝났으면 멈췄던 자리에서 지금 자리로 이어 간다(순간 이동하지 않게).
      const done = this.endedEmote(id, t);
      if (done) {
        const end = done.at + EMOTE_MS[done.e];
        if (this.blendFrom.get(id) !== done.at) {
          const last = this.views.get(id);
          this.blendFrom.set(id, done.at);
          this.heldAt.set(id, last ? { x: last.x, y: last.y, z: last.z } : { x: b.x, y: b.y, z: b.z });
        }
        const held = this.heldAt.get(id)!;
        const k = ease((t - end) / 600);
        if (Math.hypot(held.x - b.x, held.y - b.y) > 0.05) {
          const moving = k < 1;
          b = { ...b, x: lerp(held.x, b.x, k), y: lerp(held.y, b.y, k), z: lerp(held.z, b.z, k), pose: moving && !b.seated ? "walk" : b.pose, face: moving ? Math.atan2(b.y - held.y, b.x - held.x) : b.face };
        }
      }
    }
    // 커플룩(같은 후드를 같은 색으로)이나 짝 옷(한 벌씩)을 입고 가까이 서 있으면 가끔 하트를 띄운다.
    if (!a.spec.guest && !a.spec.pet && !b.bubble && b.pose !== "walk" && (t + (hash(id) % 3000)) % 9000 < 2400) {
      const sit = situationNow();
      for (const [oid, o] of this.actors) {
        if (oid === id || o.spec.guest || o.spec.pet) continue;
        const paired = Boolean(a.spec.look.outfits && o.spec.look.outfits && pairDone(outfitNow(a.spec.look, sit), outfitNow(o.spec.look, sit)));
        if (!coupleLook(a.spec.look, o.spec.look, DRAWN) && !paired) continue;
        const ov = this.views.get(oid);
        if (ov && ov.pose !== "walk" && Math.hypot(ov.x - b.x, ov.y - b.y) < 1.3) b.bubble = "heart";
      }
    }
    // 캐릭터가 바라는 것: 배가 고프면 밥그릇, 시무룩하면 '…' 말풍선(자거나 돌봄을 받는 동안, 다른 말풍선이 있으면 말고)
    const cond = a.spec.cond;
    if (cond && !em && !b.bubble && b.pose !== "sleep" && b.pose !== "walk") {
      const k = (t + (hash(id) % 5000)) % (cond.hungry === 2 ? 6000 : 10000);
      if (cond.hungry && k < 2400) b.bubble = "bowl";
      else if (cond.sad && k < 2400) b.bubble = "…";
    }
    const fadeIn = a.appear ? Math.min(1, (t - a.appear) / 600) : 1;
    const fadeOut = a.leave !== null ? Math.max(0, 1 - (t - a.leave) / 800) : 1;
    const blink = (t + (hash(id) % 4000)) % 4200 < 130;
    return {
      x: b.x,
      y: b.y,
      z: b.z,
      face: b.face,
      pose: b.pose,
      t: Math.max(0, b.since),
      look: a.spec.look,
      blink,
      party: this.party,
      bubble: b.bubble,
      fade: Math.min(fadeIn, fadeOut),
      ...(b.lie !== undefined ? { lie: b.lie } : {}),
      ...(b.tilt !== undefined ? { tilt: b.tilt } : {}),
      ...(a.spec.pet ? { pet: a.spec.pet } : {}),
      ...(care ? { care } : {}),
      ...(a.spec.cond?.dirt ? { cond: a.spec.cond } : {}),
    };
  }

  /**
   * 그 사람이 지금 자고 있으면 이번 잠의 처음과 끝(서버 시각). 스스로 지내기의 칸을 앞뒤로 훑어 5분 안쪽의 깬 틈은
   * 한 잠으로 잇는다(밤에도 잠깐씩 뒤척인다). awake 는 그 사람이 마지막으로 둥지에 있었던 때라 처음은 그보다 앞서지 않는다
   * (들어와 있는 동안은 자러 가지 않는다). 끝은 스스로 지내기가 정한 때라 그 사람이 들어오면 그보다 일찍 깬다.
   */
  sleepSpan(id: string, awake = 0): { from: number; to: number } | null {
    const a = this.actors.get(id);
    if (!a || a.spec.pet) return null;
    const t = this.now();
    const v = this.views.get(id) ?? this.compute(id, t);
    if (!v || v.pose !== "sleep") return null;
    const asleep = (n: number) => this.brain.mind(id, n)?.act === "sleep";
    const now = Math.floor(t / SLOT);
    const gap = Math.ceil(SLEEP_GAP / SLOT);
    const look = Math.ceil(SLEEP_LOOK / SLOT);
    let first = now;
    let last = now;
    // 손으로 침대에 눕힌 잠(계획)이면 계획이 처음과 끝이다.
    const plan = a.plan;
    if (plan && t >= plan.at && t < plan.until && !asleep(now)) return { from: Math.max(plan.at, awake), to: plan.until };
    for (let n = now - 1, miss = 0; n > now - look; n--) {
      if (asleep(n)) {
        first = n;
        miss = 0;
      } else if (++miss > gap) break;
    }
    for (let n = now + 1, miss = 0; n < now + look; n++) {
      if (asleep(n)) {
        last = n;
        miss = 0;
      } else if (++miss > gap) break;
    }
    return { from: Math.min(t, Math.max(first * SLOT, awake)), to: Math.max(t, (last + 1) * SLOT) };
  }

  /** 걸어 나갈 방향: 시작한 사람·때로 정한 차례대로 여덟 방향을 보고, 그 길(나란히 걷는 옆자리까지)이 비어 있는 첫 방향 */
  private motionDir(from: Pt, em: Shown, dist: number, side: number): number | null {
    // 바닥 칸을 따라서만 걷는다: 칸의 네 축 가운데 하나로
    const first = hash(`${em.from}:${em.at}`) % 4;
    for (let k = 0; k < 4; k++) {
      const ang = (((first + k) % 4) * Math.PI) / 2;
      const [ux, uy] = [Math.cos(ang), Math.sin(ang)];
      let ok = true;
      for (let s = 0; s <= dist + 0.01 && ok; s += 0.25)
        for (const off of side ? [0, side] : [0]) {
          const x = from.x + ux * s - uy * off;
          const y = from.y + uy * s + ux * off;
          if (!this.world.walkable(Math.floor(x), Math.floor(y))) ok = false;
        }
      if (ok) return ang;
    }
    return null;
  }

  /**
   * 커플 몸짓: 손잡고 걷기(나란히 걸어 나갔다 돌아온다), 업어 주기(상대를 등에 업고 한 바퀴), 무릎베개(바닥에 앉은 무릎에
   * 상대가 머리를 대고 눕는다). 둘 다 서 있을 때만(앉아 있으면 말풍선만).
   */
  private motionView(id: string, em: Shown, t: number): Body | null {
    const lead = this.actors.get(em.from);
    const mate = em.to ? this.actors.get(em.to) : undefined;
    if (!lead || !mate) return null;
    const L = this.base(lead, em.at);
    const P = this.base(mate, em.at);
    if (L.seated || P.seated) return null;
    const el = t - em.at;
    const mine = id === em.from;
    const S: Pt = { x: L.x, y: L.y };
    const body = (x: number, y: number, face: number, pose: Pose, extra: Partial<Body> = {}): Body => ({ x, y, z: 0, face, pose, bubble: null, since: el, seated: false, ...extra });
    const approach = (to: Pt, ms: number) => {
      const k = ease(el / ms);
      return body(lerp(P.x, to.x, k), lerp(P.y, to.y, k), Math.atan2(to.y - P.y, to.x - P.x), k < 1 ? "walk" : "stand");
    };
    /** 나갔다 돌아오는 길의 자리(0~1)와 보는 방향: begin 부터 out 동안 나가고, turn 동안 돌아서고, out 동안 돌아온다 */
    const loop = (dir: number, begin: number, out: number, turn: number) => {
      if (el < begin) return { s: 0, face: dir, walking: false };
      if (el < begin + out) return { s: ease((el - begin) / out), face: dir, walking: true };
      if (el < begin + out + turn) return { s: 1, face: dir + Math.PI * ease((el - begin - out) / turn), walking: false };
      if (el < begin + 2 * out + turn) return { s: 1 - ease((el - begin - out - turn) / out), face: dir + Math.PI, walking: true };
      return { s: 0, face: dir + Math.PI, walking: false };
    };

    if (em.e === "hands") {
      const side = 0.55;
      const ang = this.motionDir(S, em, 2.2, side);
      const dir = ang ?? Math.atan2(P.y - S.y, P.x - S.x);
      const [ux, uy] = [Math.cos(dir), Math.sin(dir)];
      const span = ang === null ? 0 : 2.2;
      const meet = 600;
      const w = loop(dir, meet, 2500, 400);
      const cx = S.x + ux * span * w.s;
      const cy = S.y + uy * span * w.s;
      const beside = { x: -uy * side, y: ux * side };
      if (mine) return body(cx, cy, el < meet ? dir : w.face, w.walking ? "walk" : "stand", { bubble: w.walking && el % 2400 < 1300 ? "heart" : null });
      if (el < meet) return approach({ x: S.x + beside.x, y: S.y + beside.y }, meet);
      return body(cx + beside.x, cy + beside.y, w.face, w.walking ? "walk" : "stand");
    }

    if (em.e === "piggyback") {
      const ang = this.motionDir(S, em, 2, 0);
      const dir = ang ?? FRONT;
      const [ux, uy] = [Math.cos(dir), Math.sin(dir)];
      const span = ang === null ? 0 : 2;
      const [come, hop, off] = [700, 300, 400];
      const w = loop(dir, come + hop, 2200, 300);
      const cx = S.x + ux * span * w.s;
      const cy = S.y + uy * span * w.s;
      if (mine) return body(cx, cy, w.face, w.walking ? "walk" : "stand");
      const behind = (f: number) => ({ x: cx - Math.cos(f) * 0.16, y: cy - Math.sin(f) * 0.16 });
      if (el < come) return approach(behind(dir), come);
      const total = EMOTE_MS.piggyback;
      const lift = el < come + hop ? ease((el - come) / hop) : el > total - off ? 1 - ease((el - (total - off)) / off) : 1;
      const at = behind(w.face);
      return body(at.x, at.y, w.face, "ride", { z: 0.5 * lift, bubble: w.walking && el % 2200 < 1000 ? "heart" : null });
    }

    // 무릎베개: 시작한 사람이 바닥에 앉고, 상대는 그 무릎(앞 0.32칸)에 머리를 대고 눕는다.
    const ang = this.motionDir(S, em, 1.3, 0);
    const dir = ang ?? Math.atan2(P.y - S.y, P.x - S.x);
    const [ux, uy] = [Math.cos(dir), Math.sin(dir)];
    if (mine) return body(S.x, S.y, dir, "floor", { bubble: el > 1500 && el % 3200 < 1300 ? "heart" : null });
    const feet = { x: S.x + ux * 1.25, y: S.y + uy * 1.25 };
    const walkIn = 900;
    if (el < walkIn) return approach(feet, walkIn);
    const [fx, fy] = proj(feet.x, feet.y, 0);
    const [hx, hy] = proj(S.x + ux * 0.32, S.y + uy * 0.32, 0.18);
    return body(feet.x, feet.y, dir + Math.PI, "lie", { lie: (Math.atan2(hy - fy, hx - fx) * 180) / Math.PI, bubble: el % 4000 < 1600 ? "zz" : null });
  }

  /** 600ms 안에 끝난 몸짓 */
  private endedEmote(id: string, t: number): Shown | null {
    for (const s of this.shown) {
      if (s.from !== id && s.to !== id) continue;
      const end = s.at + EMOTE_MS[s.e];
      if (t > end && t < end + 600) return s;
    }
    return null;
  }

  private emoteOf(id: string, t: number): Shown | null {
    let best: Shown | null = null;
    for (const s of this.shown) {
      if (s.from !== id && s.to !== id) continue;
      if (t < s.at || t > s.at + EMOTE_MS[s.e]) continue;
      if (!best || s.at > best.at) best = s;
    }
    return best;
  }

  // ── 프레임과 구독 ──

  view(id: string) {
    return this.views.get(id) ?? null;
  }

  subscribe(id: string, fn: () => void) {
    let set = this.subs.get(id);
    if (!set) this.subs.set(id, (set = new Set()));
    set.add(fn);
    return () => {
      set!.delete(fn);
    };
  }

  subscribeLayout(fn: () => void) {
    this.layoutSubs.add(fn);
    return () => {
      this.layoutSubs.delete(fn);
    };
  }

  /** 방이 읽는 사람들의 자리: 앉은 물건이 있으면 그 물건 그림 사이에, 아니면 바닥의 그 자리에 그린다. */
  layout() {
    return this.layoutList;
  }

  tick() {
    const t = this.now();
    for (const [id, a] of this.actors) {
      if (a.leave !== null && t - a.leave > 900) {
        this.actors.delete(id);
        this.views.delete(id);
        continue;
      }
      const v = this.compute(id, t);
      if (v) this.views.set(id, v);
    }
    // 걷거나 몸짓하는 사람은 프레임마다, 앉거나 서서 숨만 쉬는 사람은 초당 15번만 다시 그린다(느린 폰).
    for (const [id, set] of this.subs) {
      const v = this.views.get(id);
      if (!v) continue;
      const busy = BUSY.has(v.pose) || (v.fade ?? 1) < 1;
      const last = this.drawn.get(id) ?? 0;
      if (!busy && t - last < 66) continue;
      this.drawn.set(id, t);
      set.forEach((fn) => fn());
    }
    const list = [...this.actors.keys()].flatMap((id) => {
      const v = this.views.get(id);
      return v ? [{ id, x: v.x, y: v.y, seat: this.seatOf(id) }] : [];
    });
    const key = list.map((l) => `${l.id}:${l.seat ? spotKey(l.seat) : `${Math.floor(l.x * 2)},${Math.floor(l.y * 2)}`}`).join("|");
    if (key !== this.layoutKey) {
      this.layoutKey = key;
      this.layoutList = list;
      this.layoutSubs.forEach((fn) => fn());
    } else this.layoutList = list;
  }

  start() {
    if (this.raf) return;
    const loop = () => {
      this.tick();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
