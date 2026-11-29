// 함께한 시간이 둥지에 남기는 것: 넓어지는 방, 기념일.
//
// 방은 둘이 둥지에서 함께 산 날(두 번째 사람이 들어온 날이 1일째)이 쌓여야 넓힐 수 있다. 스스로 적는 '처음 만난 날'은
// 바꿀 수 있어서 방 크기의 기준으로 쓰지 않는다. 기념일(50일, 100일마다, 해마다)은 처음 만난 날로 센다.

import { ROOM_MAX, ROOM_START } from "./catalog";

const DAY = 86_400_000;
const KST = 9 * 3_600_000;

export interface RoomStep {
  size: number;
  /** 둥지에서 함께한 날이 이만큼 되면 */
  days: number;
  /** 넓히는 값(깃털) */
  price: number;
}

/** 한 칸씩 넓어지는 차례: 8칸은 함께 7일째부터 … 12칸은 365일째부터 */
export const ROOM_STEPS: RoomStep[] = [
  { size: 8, days: 7, price: 200 },
  { size: 9, days: 30, price: 400 },
  { size: 10, days: 100, price: 700 },
  { size: 11, days: 200, price: 1000 },
  { size: 12, days: 365, price: 1500 },
];

/** size 칸 방의 다음 넓히기(끝까지 넓혔으면 null) */
export const nextRoom = (size: number): RoomStep | null =>
  size >= ROOM_MAX ? null : (ROOM_STEPS.find((s) => s.size === Math.max(size, ROOM_START) + 1) ?? null);

/** 한국 시각 날짜(YYYY-MM-DD)의 날 번호 */
const dayNo = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY);
const kstDay = (ms: number) => new Date(ms + KST).toISOString().slice(0, 10);

/** 둘이 둥지에서 함께 산 날: 함께 살기 시작한 날이 1일째. 아직 혼자면 0. */
export function togetherDays(pairedAt: number | null | undefined, now: number) {
  if (!pairedAt) return 0;
  return dayNo(kstDay(now)) - dayNo(kstDay(pairedAt)) + 1;
}

export interface Anniversary {
  /** days: 50일·100일마다, year: 해마다 */
  kind: "days" | "year";
  n: number;
  /** 화면에 쓰는 이름: 100일, 1주년 */
  label: string;
  /** 그날(YYYY-MM-DD) */
  day: string;
  /** 한 번만 받는 선물의 열쇠(milestones.key) */
  key: string;
}

/** 처음 만난 날(1일째)에서 그날까지 며칠째인가 */
export const dayCount = (since: string, day: string) => dayNo(day) - dayNo(since) + 1;

function yearsOn(since: string, day: string) {
  const [sy, sm, sd] = since.split("-").map(Number);
  const [y, m, d] = day.split("-").map(Number);
  // 2월 29일에 만났으면 평년에는 2월 28일에 센다.
  const leap = (yy: number) => (yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0;
  const want = sm === 2 && sd === 29 && !leap(y) ? 28 : sd;
  return m === sm && d === want && y > sy ? y - sy : 0;
}

/** 그날이 기념일이면 그 기념일(둘 다면 해마다의 것) */
export function anniversaryOn(since: string | null | undefined, day: string): Anniversary | null {
  if (!since || day < since) return null;
  const years = yearsOn(since, day);
  if (years > 0) return { kind: "year", n: years, label: `${years}주년`, day, key: `anniv:year:${years}` };
  const n = dayCount(since, day);
  if (n === 50 || (n > 0 && n % 100 === 0)) return { kind: "days", n, label: `${n}일`, day, key: `anniv:days:${n}` };
  return null;
}

/** from 날부터 가장 가까운 기념일(그날 포함)과 남은 날 */
export function nextAnniversary(since: string | null | undefined, from: string): (Anniversary & { inDays: number }) | null {
  if (!since) return null;
  const start = Math.max(dayNo(from), dayNo(since));
  for (let k = 0; k <= 400; k++) {
    const day = new Date((start + k) * DAY).toISOString().slice(0, 10);
    const a = anniversaryOn(since, day);
    if (a) return { ...a, inDays: dayNo(day) - dayNo(from) };
  }
  return null;
}

/** 기념일에 둥지가 주는 한정 물건: 해마다는 기념 케이크, 1000일마다는 추억 나무, 그 밖에는 풍선 다발 */
export function anniversaryGift(a: Anniversary) {
  if (a.kind === "year") return "cake_stand";
  if (a.n % 1000 === 0) return "memory_tree";
  return "balloons";
}
