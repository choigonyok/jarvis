// 물건·옷 밖의 살 것과 그 규칙: 별(돈으로 사는 재화), 커플 몸짓, 네컷 꾸밈, 함께 키우는 동물, 달마다 바뀌는 시즌과 패스,
// 날씨 장수, 주제 집들이, 선물 꼬리표에 붙는 날. 서버와 화면과 시험이 같은 계산을 쓴다.
//
// 값은 두 가지다: 꽃잎(둥지 공용, 지내면서 번다)과 별(사람마다, 돈으로 산다). 별로는 그때만·우리만 가질 수 있는 것
// (시즌 물건, 날씨 장수의 물건, 짝 옷, 커플 몸짓, 각인 물건, 시즌 패스)만 판다. 확률로 뽑는 것은 팔지 않는다.

import { ITEMS, itemDef } from "./catalog";
import { anniversaryOn } from "./growth";
import { WEARS, wearDef } from "./look";
import type { Sky } from "./places";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 한국 시각으로 그날(YYYY-MM-DD) */
const kstDay = (ms: number) => new Date(ms + 9 * HOUR).toISOString().slice(0, 10);

// ── 별 ──────────────────────────────────────────────────────────

export interface StarPack {
  key: string;
  stars: number;
  won: number;
}

/** 충전 꾸러미: 별 하나가 100원, 큰 꾸러미일수록 덤 */
export const STAR_PACKS: StarPack[] = [
  { key: "pack_30", stars: 30, won: 3_300 },
  { key: "pack_110", stars: 110, won: 11_000 },
  { key: "pack_350", stars: 350, won: 33_000 },
];
export const starPack = (key: string) => STAR_PACKS.find((p) => p.key === key);

// ── 커플 몸짓 ───────────────────────────────────────────────────

export interface MotionDef {
  key: string;
  name: string;
  stars: number;
  blurb: string;
}

/** 둘이 하는 동작: 둥지가 한 번 사면 둘 다 쓴다(상대를 누른 판에 나온다) */
export const MOTIONS: MotionDef[] = [
  { key: "motion_hands", name: "손잡고 걷기", stars: 50, blurb: "손을 잡고 나란히 방을 걸어요" },
  { key: "motion_piggyback", name: "업어 주기", stars: 60, blurb: "상대를 등에 업고 한 바퀴" },
  { key: "motion_lap", name: "무릎베개", stars: 60, blurb: "앉아서 무릎을 내주면 상대가 누워요" },
];
export const motionDef = (key: string) => MOTIONS.find((m) => m.key === key);

// ── 네컷 사진 ───────────────────────────────────────────────────

export type BoothKind = "frame" | "bg" | "pose";

export interface BoothDef {
  key: string;
  kind: BoothKind;
  name: string;
  /** 꽃잎. 0 이면 누구나 가진 것 */
  price: number;
}

export const BOOTH: BoothDef[] = [
  { key: "booth_frame_white", kind: "frame", name: "흰 틀", price: 0 },
  { key: "booth_frame_black", kind: "frame", name: "검은 틀", price: 0 },
  { key: "booth_frame_film", kind: "frame", name: "필름", price: 80 },
  { key: "booth_frame_lace", kind: "frame", name: "레이스", price: 120 },
  { key: "booth_frame_star", kind: "frame", name: "별빛", price: 120 },
  { key: "booth_bg_cream", kind: "bg", name: "크림", price: 0 },
  { key: "booth_bg_pink", kind: "bg", name: "분홍 노을", price: 60 },
  { key: "booth_bg_night", kind: "bg", name: "밤하늘", price: 100 },
  { key: "booth_bg_sea", kind: "bg", name: "바다", price: 100 },
  { key: "booth_bg_snow", kind: "bg", name: "눈 오는 날", price: 100 },
  { key: "booth_pose_basic", kind: "pose", name: "기본 네 컷", price: 0 },
  { key: "booth_pose_love", kind: "pose", name: "두근두근", price: 120 },
  { key: "booth_pose_silly", kind: "pose", name: "장난꾸러기", price: 80 },
];
export const boothDef = (key: string) => BOOTH.find((b) => b.key === key);

/** 포즈 묶음마다 네 컷: 둘이 어떻게 서나(src/pages/booth.tsx 가 그린다) */
export type BoothPose = "side" | "wave" | "heart" | "jump" | "lean" | "hug" | "carry" | "back" | "hop" | "peek" | "tongue" | "sparkle";
export const POSE_SETS: Record<string, BoothPose[]> = {
  booth_pose_basic: ["side", "wave", "heart", "jump"],
  booth_pose_love: ["lean", "hug", "heart", "carry"],
  booth_pose_silly: ["back", "hop", "peek", "sparkle"],
};

// ── 함께 키우는 동물 ────────────────────────────────────────────

export type PetKind = "cat" | "dog";

export interface PetDef {
  kind: PetKind;
  key: string;
  name: string;
  price: number;
  /** 이 동물이 좋아하는 집(방에 있으면 자러 간다) */
  home: string;
  sound: string;
}

export const PETS: PetDef[] = [
  { kind: "cat", key: "pet_cat", name: "고양이", price: 300, home: "cat_tower", sound: "야옹" },
  { kind: "dog", key: "pet_dog", name: "강아지", price: 300, home: "dog_house", sound: "멍멍" },
];
export const petDef = (kind: string) => PETS.find((p) => p.kind === kind);
/** 한 둥지에 함께 사는 동물은 둘까지 */
export const MAX_PETS = 2;

export interface PetWearDef {
  key: string;
  name: string;
  price: number;
  color: string;
}

/** 동물 옷: 둥지가 한 번 사면 어느 동물에게나 입힌다 */
export const PET_WEARS: PetWearDef[] = [
  { key: "petwear_ribbon", name: "리본", price: 40, color: "#E5484D" },
  { key: "petwear_scarf", name: "목도리", price: 60, color: "#3E7BC4" },
  { key: "petwear_cone", name: "고깔모자", price: 60, color: "#F2B33D" },
];
export const petWearDef = (key: string) => PET_WEARS.find((w) => w.key === key);

// ── 캐릭터 돌보기 ───────────────────────────────────────────────
//
// 둘의 캐릭터마다 배부름·깨끗함·즐거움(0~100)이 있다. 배부름과 깨끗함은 시간이 지나며 줄고 밥 먹기·씻기기로 채운다. 내 캐릭터도
// 상대 캐릭터도 돌본다. 밥은 끼니마다 식탁에 차려지는 자기 접시를 먹거나, 냉장고의 음식(남은 밥, 도시락)을 하나씩 꺼내
// 먹는다. 즐거움은 방의 TV·음악이 켜져 있는 동안 오르고, 너무 오래 켜 두면 내리고, 아무것도 켜져 있지 않으면 천천히 준다(FUN).
// 다 떨어져도 아프거나 떠나지 않는다: 말풍선과 날파리로 보일 뿐이고 한 번 돌보면 풀린다. 값은 마지막으로 잰 값과
// 그때(t)만 두고, 읽을 때 지금까지 흐른 만큼 계산한다. 즐거움의 셈에는 그 블라썸에서 TV·음악이 켜진 때(FunNow)가 든다.

export interface Care {
  full: number;
  clean: number;
  /** 즐거움(칸 이름은 예전 '기분'의 것) */
  mood: number;
  /** 이 값을 잰 때 */
  t: number;
}

/** 다 차 있던 것이 다 비기까지 걸리는 시간(즐거움은 FUN 으로 따로 센다) */
export const CARE_EMPTY_HOURS = { full: 24, clean: 72 } as const;
/** 이 아래로 내려가야 할 수 있다: 배가 덜 찼을 때 밥, 꼬질꼬질할 때 씻기기 */
export const FEED_BELOW = 70;
export const WASH_BELOW = 60;
/** 이 아래면 즐거움이 모자라다(심심해요): '오늘 돌볼 것'에 TV·음악을 켜 달라는 줄이 선다 */
export const BORED_BELOW = 50;

const MINUTE = 60_000;
/**
 * 즐거움(한 칸 = 20, 칸 눈금은 다섯 칸): 아무것도 켜져 있지 않으면 한 시간에 반 칸씩 준다(고르게). TV 가 켜져 있으면 켠 때부터
 * 30분마다 반 칸씩 오르다가 3시간을 넘기면 3시간 30분부터 30분마다 반 칸씩 내린다(너무 많이 봐서). 음악이 켜져 있으면 10분마다
 * 한 칸씩 오르다가 30분을 넘기면 40분부터 10분마다 한 칸씩 내린다(귀가 아파서). 둘 다 켜져 있으면 둘 다 센다. 그 블라썸의
 * 두 사람 모두에게 같다(물건은 둘이 함께 쓴다).
 */
export const FUN = {
  idlePerHour: 10,
  tv: { every: 30 * MINUTE, step: 10, ups: 6 },
  music: { every: 10 * MINUTE, step: 20, ups: 3 },
} as const;
/** 켜 두면 TV 보기·음악 듣기로 치는 물건 */
export const TV_KEYS = ["tv_stand", "wall_tv"];
export const MUSIC_KEYS = ["record_player", "wall_records", "piano", "keyboard_synth", "guitar_stand", "wall_guitar"];
export const funOf = (key: string): "tv" | "music" | null => (TV_KEYS.includes(key) ? "tv" : MUSIC_KEYS.includes(key) ? "music" : null);

/** 그 블라썸에서 TV·음악이 켜진 때(꺼져 있으면 null) */
export interface FunNow {
  tv: number | null;
  music: number | null;
}
export const NO_FUN: FunNow = { tv: null, music: null };

const careRound = (n: number) => Math.round(Math.max(0, Math.min(100, n)) * 100) / 100;

/** 켠 때 start 인 TV·음악이 (from, to] 사이에 바꾸는 즐거움: [때, 더하거나 빼는 값]. ups 번째까지는 오르고 그 뒤로는 내린다. */
function funSteps(start: number | null, rule: { every: number; step: number; ups: number }, from: number, to: number): [number, number][] {
  if (start === null) return [];
  const k0 = Math.max(0, Math.floor((from - start) / rule.every));
  const k1 = Math.floor((to - start) / rule.every);
  const out: [number, number][] = [];
  for (let k = k0 + 1; k <= k1; k++) out.push([start + k * rule.every, k <= rule.ups ? rule.step : -rule.step]);
  return out;
}

/** from 의 즐거움 v 가 to 까지 흐른 값: TV·음악이 바꾸는 때를 차례로 더하며 0~100 안에 둔다(넘친 만큼은 버린다) */
export function funAt(v: number, from: number, to: number, fun: FunNow): number {
  if (to <= from) return v;
  if (fun.tv === null && fun.music === null) return careRound(v - ((to - from) / HOUR) * FUN.idlePerHour);
  const steps = [...funSteps(fun.tv, FUN.tv, from, to), ...funSteps(fun.music, FUN.music, from, to)].sort((a, b) => a[0] - b[0]);
  let x = v;
  for (const [, d] of steps) x = careRound(x + d);
  return x;
}

/** now 까지 흐른 만큼 바꾼 값 */
export function tickCare(s: Care, now: number, fun: FunNow = NO_FUN): Care {
  const hours = Math.max(0, (now - s.t) / HOUR);
  if (hours === 0) return s;
  return {
    full: careRound(s.full - (hours * 100) / CARE_EMPTY_HOURS.full),
    clean: careRound(s.clean - (hours * 100) / CARE_EMPTY_HOURS.clean),
    mood: funAt(s.mood, s.t, now, fun),
    t: now,
  };
}

export type CareAct = "feed" | "wash";

/** 돌보고 난 값. 아직 할 때가 아니면 null(배부르다, 깨끗하다). */
export function applyCare(s: Care, act: CareAct, now: number, fun: FunNow = NO_FUN): Care | null {
  const c = tickCare(s, now, fun);
  if (act === "feed") return c.full < FEED_BELOW ? { ...c, full: 100 } : null;
  return c.clean < WASH_BELOW ? { ...c, clean: 100 } : null;
}

/** 지금 해 줄 돌봄: 밥(배가 덜 참), 씻기기(꼬질꼬질), 즐거움(심심함 - TV·음악을 켠다). '오늘 돌볼 것'과 등불색 단추가 읽는다. */
export function careNeeds(c: Pick<Care, "full" | "clean" | "mood">) {
  return { hungry: c.full < FEED_BELOW, dirty: c.clean < WASH_BELOW, bored: c.mood < BORED_BELOW };
}

/** TV·음악이 지금 즐거움을 올리나 내리나(꺼져 있으면 null): 내릴 차례가 오기 전부터 'down'(TV 3시간, 음악 30분이 지나면) */
export function funTrend(fun: FunNow | undefined, now: number) {
  const of = (start: number | null | undefined, rule: { every: number; ups: number }) =>
    start === null || start === undefined ? null : now - start >= rule.every * rule.ups ? ("down" as const) : ("up" as const);
  return { tv: of(fun?.tv, FUN.tv), music: of(fun?.music, FUN.music) };
}

/** 즐거움을 말로: 음악·TV 를 너무 오래 켜 두었으면 그것을, 켜져 있으면 무엇을 하는지, 아니면 수치(신나요·심심해요) */
export function funWord(v: number, fun: FunNow | undefined, now: number) {
  const t = funTrend(fun, now);
  if (t.music === "down") return "귀가 아파요";
  if (t.tv === "down") return "TV를 너무 봤어요";
  if (t.music === "up") return "음악 듣는 중";
  if (t.tv === "up") return "TV 보는 중";
  return careWord("mood", v);
}

/**
 * 수치를 말로(해 줄 때가 된 경계에서 말이 바뀐다): 배불러요·출출해요·배고파요, 깨끗해요·꼬질꼬질해요·씻고 싶어요,
 * 신나요·괜찮아요·심심해요·시무룩해요
 */
export function careWord(kind: "full" | "clean" | "mood", v: number) {
  if (kind === "full") return v >= FEED_BELOW ? "배불러요" : v >= 30 ? "출출해요" : "배고파요";
  if (kind === "clean") return v >= WASH_BELOW ? "깨끗해요" : v >= 25 ? "꼬질꼬질해요" : "씻고 싶어요";
  return v >= 70 ? "신나요" : v >= BORED_BELOW ? "괜찮아요" : v >= 30 ? "심심해요" : "시무룩해요";
}

// ── 행복도 ───────────────────────────────────────────────────────
//
// 캐릭터의 행복도(0~100)는 배부름·깨끗함·즐거움의 평균이다. 깨끗함은 몸(욕조에서 씻기면 다시 찬다)과 방의 청결도(먼지)의 평균이라,
// 방을 치워도 씻겨도 오른다. 서버가 매시간 적어 두고(worker 의 happy_log), 오전 10시에 둘의 지난 24시간 평균으로 꽃잎을 준다.

/** 깨끗함: 몸 깨끗함과 방 청결도의 평균 */
export const cleanOf = (body: number, room: number) => (body + room) / 2;

/** 행복도: 배부름·깨끗함·즐거움의 평균(반올림) */
export const happyOf = (full: number, body: number, room: number, fun: number) => Math.round((full + cleanOf(body, room) + fun) / 3);

/** 깨끗함을 말로: 둘 중 모자란 쪽을 말한다(몸이면 씻을 때, 방이면 치울 때) */
export function cleanWord(body: number, room: number) {
  const v = cleanOf(body, room);
  if (v >= WASH_BELOW && body >= WASH_BELOW && room >= WASH_BELOW) return "깨끗해요";
  if (body <= room) return body < 25 ? "씻고 싶어요" : "꼬질꼬질해요";
  return room < 35 ? "방을 치울 때예요" : "방에 먼지가 보여요";
}

/** 꽃잎을 주는 시각(한국 시각 오전 10시) */
export const HAPPY_PETAL_HOUR = 10;

/** 오전 10시의 꽃잎: 둘의 지난 24시간 평균 행복도의 십의 자리(0~10개, 소수점은 버린다) */
export function happyPetals(avg: number) {
  const v = Math.round(avg * 100) / 100;
  return Math.max(0, Math.min(10, Math.floor(v / 10)));
}

/** 캐릭터의 지금 모습 한 줄: 가장 급한 것 하나(없으면 기분이 좋다고) */
export function careLine(c: Pick<Care, "full" | "clean" | "mood">) {
  const n = careNeeds(c);
  if (n.hungry && c.full < 30) return "배고파해요";
  if (c.mood < 30) return "시무룩해요";
  if (n.hungry) return "출출해해요";
  if (n.dirty) return "꼬질꼬질해요";
  if (n.bored) return "심심해해요";
  return c.mood >= 70 ? "기분 좋아요" : "잘 지내요";
}

/** 도시락: 꽃잎으로 하나씩 사서 냉장고에 넣어 두고, 배고플 때 꺼내 먹는다(냉장고 칸만큼만 둔다, shared/meals.ts). */
export const MEALS = { name: "도시락", count: 1, price: 6 } as const;

// ── 시즌 ────────────────────────────────────────────────────────

export interface SeasonDef {
  month: number;
  name: string;
  blurb: string;
}

/** 달마다의 시즌: 그 달에만 파는 물건·옷(catalog·look 의 season)과 그 달의 패스 */
export const SEASONS: SeasonDef[] = [
  { month: 1, name: "새해", blurb: "떡국 한 그릇과 복주머니" },
  { month: 2, name: "두근두근", blurb: "초콜릿 향이 나는 달" },
  { month: 12, name: "겨울 축제", blurb: "트리에 불을 켜는 달" },
];
export const seasonDef = (month: number) => SEASONS.find((s) => s.month === month) ?? null;

/** 한국 시각으로 그 달(1~12) */
export const monthOf = (ms: number) => Number(kstDay(ms).slice(5, 7));
/** 시즌·패스의 키: YYYY-MM */
export const seasonKey = (ms: number) => kstDay(ms).slice(0, 7);
/** 그 달의 마지막 날(YYYY-MM-DD) */
export function seasonLastDay(ms: number) {
  const [y, m] = kstDay(ms).split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** YYYY-MM-DD → "12월 6일" */
export const monthDay = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;

/** 그 달의 시즌 물건과 옷(키, 값은 별) */
export function seasonGoods(month: number): string[] {
  return [...ITEMS.filter((i) => i.season === month).map((i) => i.key), ...WEARS.filter((w) => w.season === month).map((w) => w.key)];
}

/** 지금 상점에서 살 수 있나: 시즌 것은 그 달에만, 날씨 장수의 것은 장수에게서만, 기념일·집들이 것은 팔지 않는다 */
export function onSale(key: string, ms: number): boolean {
  const item = itemDef(key);
  if (item) {
    if (item.limited || item.peddler) return false;
    return item.season ? item.season === monthOf(ms) : true;
  }
  const wear = wearDef(key);
  if (wear) {
    if (wear.free) return false;
    return wear.season ? wear.season === monthOf(ms) : true;
  }
  return Boolean(motionDef(key) || (boothDef(key) && boothDef(key)!.price > 0) || petWearDef(key));
}

// ── 시즌 패스 ───────────────────────────────────────────────────

/** 한 단계에 드는 점수, 단계 수, 패스를 여는 값(별) */
export const PASS_LEVEL_XP = 100;
export const PASS_LEVELS = 10;
export const PASS_STARS = 100;

/** 둘이 지내면 쌓이는 패스 점수(꽃잎 보상과 같은 때) */
export const PASS_XP = {
  attend: 20,
  diary: 15,
  clean: 3,
  helpClean: 2,
  guestbook: 5,
  water: 2,
  feed: 1,
  scrub: 3,
  vote: 1,
  present: 10,
  careFeed: 2,
  careWash: 3,
  carePlay: 2,
} as const;

/** 패스 칸의 보상. 별은 사서만 얻는다(별 칸에서 충전): 패스는 꽃잎과 시즌 물건·옷을 준다. */
export interface PassReward {
  feathers?: number;
  /** 그 달의 시즌 물건·옷 중 몇 번째(seasonGoods) */
  good?: number;
}

/** 단계마다 받는 것: 누구나 받는 줄(free)과 패스를 연 둥지가 받는 줄(premium) */
export const PASS_FREE: PassReward[] = [
  { feathers: 20 },
  { feathers: 20 },
  { feathers: 30 },
  { feathers: 30 },
  { feathers: 40 },
  { feathers: 40 },
  { feathers: 50 },
  { feathers: 50 },
  { feathers: 60 },
  { feathers: 100 },
];
export const PASS_PREMIUM: PassReward[] = [
  { feathers: 50 },
  { feathers: 60 },
  { good: 0 },
  { feathers: 100 },
  { feathers: 100 },
  { good: 1 },
  { feathers: 150 },
  { feathers: 150 },
  { feathers: 200 },
  { good: 2 },
];

/** 점수로 닿은 단계(0~PASS_LEVELS) */
export const passLevel = (xp: number) => Math.min(PASS_LEVELS, Math.floor(Math.max(0, xp) / PASS_LEVEL_XP));
/** 받은 칸의 이름: f3(누구나 줄 3단계), p3(패스 줄 3단계) */
export const passSlot = (track: "f" | "p", level: number) => `${track}${level}`;

// ── 날씨 장수 ───────────────────────────────────────────────────

/** 비 오는 날·눈 오는 날에만 찾아와 그날만 파는 물건(값은 별, catalog 의 peddler) */
export function peddlerPool(sky: Sky): string[] {
  const kind = sky === "snow" ? "snow" : sky === "rain" || sky === "storm" ? "rain" : null;
  if (!kind) return [];
  return ITEMS.filter((i) => i.peddler === kind).map((i) => i.key);
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * 그날 장수가 가져온 물건 둘(둥지마다 다르고 하루 동안 같다). 뽑기가 아니다: 보이는 것을 사면 그것을 받는다.
 * 그해 첫눈이 온 날에는 눈사람을 꼭 가져온다.
 */
export function peddlerStock(day: string, coupleId: string, sky: Sky, firstSnow = false): string[] {
  const pool = peddlerPool(sky);
  if (!pool.length) return [];
  const order = [...pool].sort((a, b) => hash(`${day}:${coupleId}:${a}`) - hash(`${day}:${coupleId}:${b}`));
  const stock = order.slice(0, 2);
  if (firstSnow && sky === "snow" && pool.includes("snowman") && !stock.includes("snowman")) stock[stock.length - 1] = "snowman";
  return stock;
}

/** 첫눈을 세는 겨울: 11월부터 다음 해 3월까지를 한 겨울로(키는 시작한 해) */
export function winterOf(day: string) {
  const [y, m] = day.split("-").map(Number);
  return m >= 11 ? y : y - 1;
}

// ── 주제 집들이 ─────────────────────────────────────────────────

/** 주마다 돌아가며 내는 주제 */
export const THEMES = [
  "겨울 캠핑",
  "크리스마스 파티",
  "새해 첫날",
  "작은 카페",
  "책 읽는 방",
  "바닷가 오두막",
  "벚꽃 피크닉",
  "비 오는 날",
  "게임하는 밤",
  "식물 가득",
  "영화 보는 밤",
  "초록 숲",
];

/** 한국 시각 월요일에 시작하는 그 주(YYYY-Www, ISO 주) */
export function weekKey(ms: number): string {
  const [y, m, d] = kstDay(ms).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = (date.getUTCDay() + 6) % 7; // 월요일 0
  date.setUTCDate(date.getUTCDate() - dow + 3); // 그 주의 목요일
  const year = date.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week = 1 + Math.round((date.getTime() - jan4.getTime()) / DAY / 7 - 3 / 7 + ((jan4.getUTCDay() + 6) % 7) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** 그 주의 일요일(YYYY-MM-DD, 한국 시각): 투표가 끝나는 날 */
export function weekLastDay(ms: number) {
  const [y, m, d] = kstDay(ms).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() + (6 - dow));
  return date.toISOString().slice(0, 10);
}

/** 그 주의 주제 */
export function themeOf(week: string) {
  const [y, w] = week.split("-W").map(Number);
  return THEMES[(y * 53 + w) % THEMES.length];
}

/** 둘 중 하나를 고르면 두 방의 점수가 움직인다(엘로, K=24) */
export function elo(winner: number, loser: number, k = 24): [number, number] {
  const expect = 1 / (1 + 10 ** ((loser - winner) / 400));
  const d = k * (1 - expect);
  return [Math.round((winner + d) * 10) / 10, Math.round((loser - d) * 10) / 10];
}

/** 주가 끝나면 1·2·3등이 받는 꽃잎, 투표 한 번에 받는 꽃잎과 하루 한도 */
export const CONTEST_PRIZES = [300, 200, 100];
export const VOTE_FEATHERS = 1;
export const VOTE_PAID_PER_DAY = 10;

// ── 선물에 붙는 날 ──────────────────────────────────────────────

const HOLIDAYS: Record<string, string> = {
  "01-01": "새해 첫날",
  "02-14": "발렌타인데이",
  "03-14": "화이트데이",
  "11-11": "빼빼로데이",
  "12-24": "크리스마스이브",
  "12-25": "크리스마스",
};

/** 그날이 무슨 날인가(선물 꼬리표): 둘의 기념일, 받는 사람의 생일, 모두의 날. 아니면 null */
export function occasionOn(day: string, since: string | null | undefined, birthday: string | null | undefined): string | null {
  const a = anniversaryOn(since, day);
  if (a) return a.label;
  if (birthday && day.slice(5) === birthday) return "생일";
  return HOLIDAYS[day.slice(5)] ?? null;
}

/** 꼬리표 한 줄: "바다가 100일에 준 것", "바다가 준 것" */
export function tagLine(from: string, occasion: string | null | undefined) {
  return occasion ? `${from}${batchim(from) ? "이" : "가"} ${occasion}에 준 것` : `${from}${batchim(from) ? "이" : "가"} 준 것`;
}

function batchim(word: string) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return false;
  return (c - 0xac00) % 28 !== 0;
}

/** MM-DD 가 맞는 생일인가 */
export function isBirthday(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{2}-\d{2}$/.test(v)) return false;
  const [m, d] = v.split("-").map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(2024, m, 0)).getUTCDate();
}

/** 다음 생일까지 며칠(오늘이면 0) */
export function daysToBirthday(birthday: string, today: string) {
  const [y] = today.split("-").map(Number);
  const t = Date.parse(`${today}T00:00:00Z`);
  for (const year of [y, y + 1]) {
    const md = birthday === "02-29" && new Date(Date.UTC(year, 1, 29)).getUTCMonth() !== 1 ? "02-28" : birthday;
    const b = Date.parse(`${year}-${md}T00:00:00Z`);
    if (b >= t) return Math.round((b - t) / DAY);
  }
  return 365;
}

// ── 무엇이든 하나로: 찜·살펴보기 카드가 읽는 모양 ───────────────

export type GoodType = "item" | "wear" | "motion" | "booth" | "petwear";

export interface Good {
  key: string;
  type: GoodType;
  name: string;
  blurb: string;
  /** 꽃잎 값(별로 파는 것은 0) */
  feathers: number;
  /** 별 값(꽃잎으로 파는 것은 0) */
  stars: number;
  /** 상점에서 늘 팔지 않는 까닭: 시즌(그 달), 날씨 장수, 기념일 선물, 집들이 상 */
  limited: "season" | "peddler" | "anniversary" | "prize" | null;
  season: number | null;
  /** 누구나 가진 것 */
  free: boolean;
}

export function goodOf(key: string): Good | null {
  const item = itemDef(key);
  if (item) {
    const limited = item.season ? "season" : item.peddler ? "peddler" : item.prize ? "prize" : item.limited ? "anniversary" : null;
    return {
      key,
      type: "item",
      name: item.name,
      blurb: item.blurb,
      feathers: item.stars ? 0 : item.price,
      stars: item.stars ?? 0,
      limited,
      season: item.season ?? null,
      free: false,
    };
  }
  const wear = wearDef(key);
  if (wear)
    return {
      key,
      type: "wear",
      name: wear.name,
      blurb: wear.blurb,
      feathers: wear.stars ? 0 : wear.price,
      stars: wear.stars ?? 0,
      limited: wear.season ? "season" : null,
      season: wear.season ?? null,
      free: Boolean(wear.free),
    };
  const motion = motionDef(key);
  if (motion) return { key, type: "motion", name: motion.name, blurb: motion.blurb, feathers: 0, stars: motion.stars, limited: null, season: null, free: false };
  const booth = boothDef(key);
  if (booth)
    return { key, type: "booth", name: `네컷 ${booth.name}`, blurb: booth.kind === "frame" ? "네컷 사진 틀" : booth.kind === "bg" ? "네컷 사진 배경" : "네컷 사진 포즈 묶음", feathers: booth.price, stars: 0, limited: null, season: null, free: booth.price === 0 };
  const pw = petWearDef(key);
  if (pw) return { key, type: "petwear", name: `동물 ${pw.name}`, blurb: "함께 키우는 동물에게 입혀요", feathers: pw.price, stars: 0, limited: null, season: null, free: false };
  return null;
}

/** 값 한 줄: "꽃잎 120", "별 40" */
export function priceLine(g: Pick<Good, "feathers" | "stars">) {
  return g.stars ? `별 ${g.stars}` : `꽃잎 ${g.feathers}`;
}
