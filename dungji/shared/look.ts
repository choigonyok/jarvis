// 둥지에 사는 둘의 모습: 캐릭터(손으로 그린 곰·토끼·고양이), 후드(동물 귀), 후드 색, 모자, 안경. 서버(산 옷인지 확인)와 화면(그림)이 같은 목록을 본다.
// 사람마다 산 옷(wears 표)이 따로 있고, 입은 모습은 users.look(JSON)이다.

export type WearSlot = "char" | "hood" | "color" | "hat" | "glasses";

export interface WearDef {
  key: string;
  name: string;
  slot: WearSlot;
  price: number;
  blurb: string;
  /** 처음부터 누구나 가진 것 */
  free?: boolean;
}

export interface Look {
  /** 손으로 그린 캐릭터(그림 폴더는 public/chars/<char_ 뒤 이름>) */
  char: string;
  hood: string;
  color: string;
  hat: string | null;
  glasses: string | null;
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
  // 후드 색
  { key: "color_cream", name: "크림", slot: "color", price: 0, free: true, blurb: "따뜻한 우유색" },
  { key: "color_mint", name: "민트", slot: "color", price: 0, free: true, blurb: "둥지의 물빛" },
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
  { key: "hat_beret", name: "베레모", slot: "hat", price: 60, blurb: "비스듬히 얹은 둥근 모자" },
  { key: "hat_cap", name: "야구 모자", slot: "hat", price: 50, blurb: "챙이 앞을 본다" },
  { key: "hat_ribbon", name: "리본", slot: "hat", price: 40, blurb: "머리 옆에 큰 리본" },
  { key: "hat_crown", name: "꽃 화관", slot: "hat", price: 90, blurb: "작은 꽃을 둥글게 엮었다" },
  { key: "hat_beanie", name: "털모자", slot: "hat", price: 50, blurb: "방울 달린 겨울 모자" },
  // 안경
  { key: "glasses_round", name: "동그란 안경", slot: "glasses", price: 50, blurb: "얇은 금테" },
  { key: "glasses_sun", name: "선글라스", slot: "glasses", price: 60, blurb: "까만 알" },
  { key: "glasses_heart", name: "하트 안경", slot: "glasses", price: 70, blurb: "분홍 하트 알" },
];

/** 후드 색: 바탕, 그늘(오른쪽 아래 면·테두리), 밝은 곳(배·귀 안) */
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

/** 처음 모습: 먼저 온 사람은 곰(곰 후드), 나중에 온 사람은 토끼(고양이 후드). 색은 사람마다 firstColor 로 */
export const DEFAULT_LOOKS: Look[] = [
  { char: "char_bear", hood: "hood_bear", color: "color_cream", hat: null, glasses: null },
  { char: "char_rabbit", hood: "hood_cat", color: "color_mint", hat: null, glasses: null },
];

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
    glasses: slotIs(v.glasses, "glasses") ? v.glasses! : null,
  };
}

/** 입으려는 모습이 맞는지: 칸마다 그 칸의 옷이고, 가진 옷(또는 누구나 가진 옷)이어야 한다. 맞지 않으면 그 까닭.
 *  캐릭터는 빠져도 된다(캐릭터 칸이 없는 화면이 보낸 모습은 지금 캐릭터를 그대로 둔다). */
export function lookProblem(look: Partial<Look>, owned: Set<string>): string | null {
  const has = (k: string) => owned.has(k) || Boolean(wearDef(k)?.free);
  if (look.char != null && (!slotIs(look.char, "char") || !has(look.char))) return "그 캐릭터는 아직 없어요.";
  if (!slotIs(look.hood, "hood") || !has(look.hood!)) return "그 후드는 아직 없어요.";
  if (!slotIs(look.color, "color") || !has(look.color!)) return "그 색은 아직 없어요.";
  if (look.hat != null && (!slotIs(look.hat, "hat") || !has(look.hat))) return "그 모자는 아직 없어요.";
  if (look.glasses != null && (!slotIs(look.glasses, "glasses") || !has(look.glasses))) return "그 안경은 아직 없어요.";
  return null;
}

/** 커플룩: 같은 후드를 같은 색으로 */
export const coupleLook = (a: Look | undefined, b: Look | undefined) => Boolean(a && b && a.hood === b.hood && a.color === b.color);
