// 둥지에 사는 둘의 모습: 캐릭터(손으로 그린 곰·토끼·고양이), 후드(동물 귀), 후드 색, 모자, 망토, 안경, 상황복. 서버(산 옷인지 확인)와 화면(그림)이 같은 목록을 본다.
// 사람마다 산 옷(wears 표)이 따로 있고, 입은 모습은 users.look(JSON)이다.

export type WearSlot = "char" | "hood" | "color" | "hat" | "cape" | "glasses" | "outfit";

/** 방이 아는 지금 상황: 평소, 밤, 비, 눈. 상황마다 고른 옷(outfits)으로 알아서 갈아입는다. */
export type Situation = "day" | "night" | "rain" | "snow";
export const SITUATIONS: Situation[] = ["day", "night", "rain", "snow"];
export const SITUATION_NAMES: Record<Situation, string> = { day: "평소", night: "밤", rain: "비 오는 날", snow: "눈 오는 날" };

export interface WearDef {
  key: string;
  name: string;
  slot: WearSlot;
  price: number;
  blurb: string;
  /** 처음부터 누구나 가진 것 */
  free?: boolean;
  /** 별로 판다(값은 별): 시즌 옷, 짝 옷 */
  stars?: number;
  /** 그 달(1~12)에만 판다 */
  season?: number;
  /** 옷(outfit)이 어울리는 상황: 처음 고를 때와 옷장에서 앞에 놓는 데 쓴다 */
  when?: Situation;
  /** 짝 옷: 같은 pair 의 두 벌이 한 세트. 한 번 사면 둘이 한 벌씩 받는다 */
  pair?: string;
}

/** 옷(outfit)의 그림: 몸을 칠하는 바탕색과 무늬(scripts/char-sprites.mjs 가 캐릭터마다 뽑는다) */
export interface OutfitFill {
  base: string;
  pattern?: "stripe" | "star" | "dots" | "check" | "trim" | "zigzag" | "heart-l" | "heart-r" | "heart" | "gloss" | "knit" | "band";
  accent?: string;
}

export interface Look {
  /** 손으로 그린 캐릭터(그림 폴더는 public/chars/<char_ 뒤 이름>) */
  char: string;
  hood: string;
  color: string;
  hat: string | null;
  /** 목에 둘러 등에 늘어뜨리는 망토. 없거나 null 이면 두르지 않는다. */
  cape?: string | null;
  glasses: string | null;
  /** 상황마다 입는 옷(없으면 후드 색 그대로) */
  outfits: Record<Situation, string | null>;
}

export const WEARS: WearDef[] = [
  // 캐릭터: 누구나 언제든 무료로 바꾼다
  { key: "char_bear", name: "곰", slot: "char", price: 0, free: true, blurb: "동그란 귀" },
  { key: "char_rabbit", name: "토끼", slot: "char", price: 0, free: true, blurb: "쫑긋 선 긴 귀" },
  { key: "char_cat", name: "고양이", slot: "char", price: 0, free: true, blurb: "뾰족한 귀" },
  // 후드
  { key: "hood_bear", name: "곰 후드", slot: "hood", price: 0, free: true, blurb: "동그란 귀와 꼬리" },
  { key: "hood_cat", name: "고양이 후드", slot: "hood", price: 0, free: true, blurb: "뾰족한 귀와 긴 꼬리" },
  { key: "hood_rabbit", name: "토끼 후드", slot: "hood", price: 80, blurb: "쫑긋 선 긴 귀" },
  { key: "hood_frog", name: "개구리 후드", slot: "hood", price: 100, blurb: "머리 위 동그란 눈" },
  { key: "hood_chick", name: "병아리 후드", slot: "hood", price: 100, blurb: "삐죽 솟은 깃털 세 가닥" },
  { key: "hood_dino", name: "공룡 후드", slot: "hood", price: 120, blurb: "등을 따라 난 뿔" },
  { key: "hood_sheep", name: "양 후드", slot: "hood", price: 120, blurb: "몽실한 털과 말린 뿔" },
  // 옷: 상황마다 알아서 갈아입는다(잠옷·우비·패딩은 한 벌씩 누구나 가졌다)
  { key: "outfit_pj_stripe", name: "줄무늬 잠옷", slot: "outfit", price: 0, free: true, when: "night", blurb: "밤이면 갈아입는 잠옷" },
  { key: "outfit_pj_star", name: "별무늬 잠옷", slot: "outfit", price: 120, when: "night", blurb: "별이 총총 박힌 잠옷" },
  { key: "outfit_rain_yellow", name: "노란 우비", slot: "outfit", price: 0, free: true, when: "rain", blurb: "비 오는 날의 우비" },
  { key: "outfit_rain_frog", name: "개구리 우비", slot: "outfit", price: 120, when: "rain", blurb: "초록 개구리 우비" },
  { key: "outfit_snow_red", name: "빨간 패딩", slot: "outfit", price: 0, free: true, when: "snow", blurb: "눈 오는 날의 패딩" },
  { key: "outfit_snow_knit", name: "눈꽃 스웨터", slot: "outfit", price: 120, when: "snow", blurb: "눈꽃 무늬 털옷" },
  { key: "outfit_santa", name: "산타 옷", slot: "outfit", price: 0, stars: 40, season: 12, when: "day", blurb: "12월에만 파는 빨간 옷" },
  { key: "outfit_seolbim", name: "설빔", slot: "outfit", price: 0, stars: 40, season: 1, when: "day", blurb: "1월에만 파는 고운 옷" },
  { key: "outfit_valentine", name: "하트 옷", slot: "outfit", price: 0, stars: 40, season: 2, when: "day", blurb: "2월에만 파는 분홍 옷" },
  // 짝 옷: 둘이 한 벌씩 입어야 완성(한 번 사면 둘 다 받는다)
  { key: "outfit_ketchup", name: "케첩", slot: "outfit", price: 0, stars: 80, pair: "sauce", when: "day", blurb: "머스터드와 짝" },
  { key: "outfit_mustard", name: "머스터드", slot: "outfit", price: 0, stars: 80, pair: "sauce", when: "day", blurb: "케첩과 짝" },
  { key: "outfit_heart_l", name: "반쪽 하트(왼쪽)", slot: "outfit", price: 0, stars: 80, pair: "heart", when: "day", blurb: "나란히 서면 하트 하나" },
  { key: "outfit_heart_r", name: "반쪽 하트(오른쪽)", slot: "outfit", price: 0, stars: 80, pair: "heart", when: "day", blurb: "나란히 서면 하트 하나" },
  // 후드 색
  { key: "color_cream", name: "크림", slot: "color", price: 0, free: true, blurb: "따뜻한 우유색" },
  { key: "color_mint", name: "민트", slot: "color", price: 0, free: true, blurb: "어항 속 물빛" },
  { key: "color_pink", name: "분홍", slot: "color", price: 0, free: true, blurb: "볼 빛깔" },
  { key: "color_sky", name: "하늘", slot: "color", price: 0, free: true, blurb: "맑은 날의 창" },
  { key: "color_palesky", name: "연하늘", slot: "color", price: 0, free: true, blurb: "새벽의 옅은 하늘" },
  { key: "color_palepink", name: "연분홍", slot: "color", price: 0, free: true, blurb: "벚꽃 잎 빛깔" },
  { key: "color_lemon", name: "레몬", slot: "color", price: 40, blurb: "새콤한 노랑" },
  { key: "color_lavender", name: "라벤더", slot: "color", price: 40, blurb: "저녁 하늘" },
  { key: "color_coral", name: "산호", slot: "color", price: 40, blurb: "여름 바다" },
  { key: "color_choco", name: "초코", slot: "color", price: 60, blurb: "진한 갈색" },
  { key: "color_charcoal", name: "먹색", slot: "color", price: 60, blurb: "밤처럼 짙은 회색" },
  // 모자
  { key: "hat_santa", name: "산타 모자", slot: "hat", price: 50, blurb: "하얀 털을 두른 빨간 모자" },
  { key: "hat_party", name: "생일 고깔모자", slot: "hat", price: 50, blurb: "빨강·노랑 줄무늬 고깔" },
  { key: "hat_beret", name: "베레모", slot: "hat", price: 60, blurb: "비스듬히 얹은 둥근 모자" },
  { key: "hat_cap", name: "야구 모자", slot: "hat", price: 50, blurb: "챙이 앞을 본다" },
  { key: "hat_ribbon", name: "리본", slot: "hat", price: 40, blurb: "머리 옆에 큰 리본" },
  { key: "hat_crown", name: "꽃 화관", slot: "hat", price: 90, blurb: "작은 꽃을 둥글게 엮었다" },
  { key: "hat_beanie", name: "털모자", slot: "hat", price: 50, blurb: "방울 달린 겨울 모자" },
  // 망토
  { key: "cape_santa", name: "산타 망토", slot: "cape", price: 50, blurb: "흰 털과 리본을 단 빨간 망토" },
  // 안경
  { key: "glasses_alien", name: "외계인 선글라스", slot: "glasses", price: 60, blurb: "초록 테에 눈꼬리 올라간 까만 알" },
  { key: "glasses_round", name: "동그란 안경", slot: "glasses", price: 50, blurb: "얇은 금테" },
  { key: "glasses_sun", name: "선글라스", slot: "glasses", price: 60, blurb: "까만 알" },
  { key: "glasses_heart", name: "하트 안경", slot: "glasses", price: 70, blurb: "분홍 하트 알" },
];

/** 후드 색: 바탕, 그늘(오른쪽 아래 면·테두리), 밝은 곳(배·귀 안) */
/**
 * 사용자 그림(public/chars 의 캐릭터, hats·capes·glasses 의 쓰는 것, furniture 의 손그림 가구)의 판: 그림을 다시 뽑으면 바꾼다.
 * 그림 주소에 붙여(?v=) 배포하자마자 새 그림을 받게 한다 - 주소가 그대로면 가장자리·브라우저 캐시(public/_headers: 한 시간,
 * 그 뒤에는 쓰면서 새로)가 옛 그림을 준다.
 */
export const CHAR_ART = "c10";
/** 캐릭터 그림 한 장의 주소: dir 은 /chars/<캐릭터>, name 은 확장자를 뺀 파일 이름 */
export const charArt = (dir: string, name: string) => `${dir}/${name}.png?v=${CHAR_ART}`;

export const COLORS: Record<string, { base: string; shade: string; light: string }> = {
  color_cream: { base: "#F3E6CF", shade: "#C9B28E", light: "#FFF8EA" },
  color_mint: { base: "#A9DCCF", shade: "#6FAE9F", light: "#E2F5EF" },
  color_pink: { base: "#F5C3C1", shade: "#D18F8C", light: "#FDE7E4" },
  color_sky: { base: "#B9DCF0", shade: "#7FAECB", light: "#E6F4FB" },
  color_palesky: { base: "#DFECF6", shade: "#99BBD0", light: "#F2F7FB" },
  color_palepink: { base: "#FAECF0", shade: "#D5ADAE", light: "#FDF7F9" },
  color_lemon: { base: "#F7DF83", shade: "#CDAE45", light: "#FFF5CC" },
  color_lavender: { base: "#CFC2EC", shade: "#9C8CC6", light: "#EEE8FA" },
  color_coral: { base: "#F4A58C", shade: "#CC7458", light: "#FDDCCF" },
  color_choco: { base: "#A87C5F", shade: "#7A5640", light: "#D9BBA4" },
  color_charcoal: { base: "#5E646B", shade: "#3E4349", light: "#9AA0A6" },
};

/** 처음 상황복: 평소엔 후드 색 그대로, 밤엔 잠옷, 비엔 우비, 눈엔 패딩 */
export const DEFAULT_OUTFITS: Record<Situation, string | null> = { day: null, night: "outfit_pj_stripe", rain: "outfit_rain_yellow", snow: "outfit_snow_red" };

/** 처음 모습: 먼저 온 사람은 곰(곰 후드), 나중에 온 사람은 토끼(고양이 후드). 색은 사람마다 firstColor 로 */
export const DEFAULT_LOOKS: Look[] = [
  { char: "char_bear", hood: "hood_bear", color: "color_cream", hat: null, glasses: null, outfits: { ...DEFAULT_OUTFITS } },
  { char: "char_rabbit", hood: "hood_cat", color: "color_mint", hat: null, glasses: null, outfits: { ...DEFAULT_OUTFITS } },
];

/** 옷마다의 그림(바탕색·무늬) */
export const OUTFIT_FILLS: Record<string, OutfitFill> = {
  outfit_pj_stripe: { base: "#CFE3F5", pattern: "stripe", accent: "#FFFFFF" },
  outfit_pj_star: { base: "#5B6A9A", pattern: "star", accent: "#FFE08A" },
  outfit_rain_yellow: { base: "#F7D24A", pattern: "gloss", accent: "#FFF6C8" },
  outfit_rain_frog: { base: "#8CCB6A", pattern: "dots", accent: "#D8F0C6" },
  outfit_snow_red: { base: "#E0584F", pattern: "band", accent: "#FFFFFF" },
  outfit_snow_knit: { base: "#E9E2D3", pattern: "knit", accent: "#7FA6D6" },
  outfit_santa: { base: "#D9443C", pattern: "trim", accent: "#FFFFFF" },
  outfit_seolbim: { base: "#F3B6C4", pattern: "band", accent: "#7FB8E6" },
  outfit_valentine: { base: "#F6C9D6", pattern: "heart", accent: "#E5486E" },
  outfit_ketchup: { base: "#D93A32", pattern: "zigzag", accent: "#FFFFFF" },
  outfit_mustard: { base: "#F2C230", pattern: "zigzag", accent: "#D93A32" },
  outfit_heart_l: { base: "#FFF4F6", pattern: "heart-l", accent: "#E5486E" },
  outfit_heart_r: { base: "#FFF4F6", pattern: "heart-r", accent: "#E5486E" },
};

/** 지금 상황에 입는 옷(그 상황에 고른 옷이 없으면 평소 옷, 그것도 없으면 null) */
export function outfitNow(look: Pick<Look, "outfits">, situation: Situation): string | null {
  return look.outfits[situation] ?? (situation === "day" ? null : look.outfits.day) ?? null;
}

/** 시각(한국 시각 시)과 날씨로 지금 상황: 밤 10시~아침 7시는 밤, 아니면 눈·비, 아니면 평소 */
export function situationOf(hour: number, sky: string | null | undefined): Situation {
  if (hour >= 22 || hour < 7) return "night";
  if (sky === "snow") return "snow";
  if (sky === "rain" || sky === "storm") return "rain";
  return "day";
}

/** 짝 옷의 다른 한 벌 */
export function pairOther(key: string): string | null {
  const def = WEAR_MAP.get(key);
  if (!def?.pair) return null;
  return WEARS.find((w) => w.pair === def.pair && w.key !== key)?.key ?? null;
}

/** 둘이 지금 짝 옷을 한 벌씩 입었나(그 짝의 이름) */
export function pairDone(a: string | null, b: string | null): string | null {
  if (!a || !b || a === b) return null;
  const da = WEAR_MAP.get(a);
  const db = WEAR_MAP.get(b);
  return da?.pair && da.pair === db?.pair ? da.pair : null;
}

const WEAR_MAP = new Map(WEARS.map((w) => [w.key, w]));
export const wearDef = (key: string) => WEAR_MAP.get(key);
export const FREE_WEARS = WEARS.filter((w) => w.free).map((w) => w.key);

const slotIs = (key: unknown, slot: WearSlot) => typeof key === "string" && wearDef(key)?.slot === slot;

const FREE_COLORS = ["color_cream", "color_mint", "color_pink", "color_sky"];

/** 사람마다 다른 처음 색(아이디로 정한다): 이웃이 놀러 와도 모두 같은 크림색 곰이 되지 않게 */
function firstColor(seed: string, index: number) {
  if (!seed) return DEFAULT_LOOKS[index % DEFAULT_LOOKS.length].color;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return FREE_COLORS[(h >>> 0) % FREE_COLORS.length];
}

/** 저장된 모습(JSON)을 읽는다. 모르는 값은 처음 모습(index: 둥지에 들어온 차례, seed: 사람 id)으로. */
export function readLook(json: string | null | undefined, index = 0, seed = ""): Look {
  const base = { ...DEFAULT_LOOKS[index % DEFAULT_LOOKS.length], color: firstColor(seed, index) };
  let v: Partial<Look> = {};
  try {
    v = json ? (JSON.parse(json) as Partial<Look>) : {};
  } catch {
    v = {};
  }
  return {
    char: slotIs(v.char, "char") ? v.char! : base.char,
    hood: slotIs(v.hood, "hood") ? v.hood! : base.hood,
    color: slotIs(v.color, "color") ? v.color! : base.color,
    hat: slotIs(v.hat, "hat") ? v.hat! : null,
    cape: slotIs(v.cape, "cape") ? v.cape! : null,
    glasses: slotIs(v.glasses, "glasses") ? v.glasses! : null,
    outfits: readOutfits(v.outfits),
  };
}

function readOutfits(v: unknown): Record<Situation, string | null> {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Record<Situation, unknown>>;
  const out = { ...DEFAULT_OUTFITS };
  for (const s of SITUATIONS) {
    if (!(s in o)) continue;
    const k = o[s];
    out[s] = k === null ? null : slotIs(k, "outfit") ? (k as string) : DEFAULT_OUTFITS[s];
  }
  return out;
}

/** 입으려는 모습이 맞는지: 칸마다 그 칸의 옷이고, 가진 옷(또는 누구나 가진 옷)이어야 한다. 맞지 않으면 그 까닭.
 *  캐릭터는 빠져도 된다(캐릭터 칸이 없는 화면이 보낸 모습은 지금 캐릭터를 그대로 둔다). */
export function lookProblem(look: Partial<Look>, owned: Set<string>): string | null {
  const has = (k: string) => owned.has(k) || Boolean(wearDef(k)?.free);
  if (look.char != null && (!slotIs(look.char, "char") || !has(look.char))) return "그 캐릭터는 아직 없어요.";
  if (!slotIs(look.hood, "hood") || !has(look.hood!)) return "그 후드는 아직 없어요.";
  if (!slotIs(look.color, "color") || !has(look.color!)) return "그 색은 아직 없어요.";
  if (look.hat != null && (!slotIs(look.hat, "hat") || !has(look.hat))) return "그 모자는 아직 없어요.";
  if (look.cape != null && (!slotIs(look.cape, "cape") || !has(look.cape))) return "그 망토는 아직 없어요.";
  if (look.glasses != null && (!slotIs(look.glasses, "glasses") || !has(look.glasses))) return "그 안경은 아직 없어요.";
  if (look.outfits != null) {
    if (typeof look.outfits !== "object") return "그 옷은 아직 없어요.";
    for (const s of SITUATIONS) {
      const k = (look.outfits as Partial<Record<Situation, string | null>>)[s];
      if (k != null && (!slotIs(k, "outfit") || !has(k))) return "그 옷은 아직 없어요.";
    }
  }
  return null;
}

/**
 * 커플룩: 같은 색을 입었다. 코드로 그린 사람(후드가 보인다)은 후드도 같아야 한다.
 * drawn: 손으로 그린 캐릭터 화면인가(후드가 그려지지 않는다).
 */
export const coupleLook = (a: Look | undefined, b: Look | undefined, drawn = false) => Boolean(a && b && a.color === b.color && (drawn || a.hood === b.hood));
