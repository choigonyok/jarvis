// 하루 세 끼: 둥지를 만들 때 정한 아침·점심·저녁 시각마다 식탁 접시에 한 사람 한 접시씩 밥이 차려진다. 차린 지 한 시간 안에
// 먹지 않은 접시는 냉장고로 들어가고, 냉장고가 꽉 찼으면 그 접시는 상해서 버린다. 냉장고의 음식(남은 끼니와 꽃잎으로 산 도시락)은
// 하나하나 무엇이고 언제 넣었는지 적어 두고(Food), 배고플 때 골라 꺼내 먹는다. 서버는 읽을 때마다 지금까지 흐른 만큼 끼니를 흘려
// 적는다(worker/home.ts 의 tick). 화면과 시험도 같은 계산을 쓴다.

import { itemDef } from "./catalog";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const KST = 9 * HOUR;

/** 아침·점심·저녁을 차리는 시각(한국 시각 자정부터 분) */
export type MealTimes = [number, number, number];
export type Meal = 0 | 1 | 2;

export const MEAL_NAMES = ["아침", "점심", "저녁"] as const;
/** 고르는 시각의 간격(분) */
export const MEAL_STEP = 30;
/** 끼니 사이(분): 아침→점심 4~7시간, 점심→저녁 4~9시간. 저녁→다음 아침은 하루에서 앞의 둘을 뺀 8~16시간이다. */
export const MEAL_GAPS = { lunch: [240, 420], dinner: [240, 540] } as const;
/** 정하지 않은 둥지(끼니가 생기기 전에 만든 둥지)의 시각: 오전 8시, 오후 12시 30분, 오후 6시 30분 */
export const DEFAULT_MEALS: MealTimes = [480, 750, 1110];
/** 차린 접시를 식탁에 두는 시간: 이 안에 먹지 않으면 냉장고로 */
export const PLATE_MS = HOUR;
/** 이만큼 배가 덜 찼으면 끼니를 먹는다(바로 앞 끼니를 먹었어도 다음 끼니에는 먹을 수 있게: 끼니 사이는 4시간 이상이다) */
export const MEAL_BELOW = 90;
/** 이만큼 오래 들르지 않은 둥지는 그 앞의 끼니를 세지 않는다(냉장고는 이미 찼다) */
const LOOK_BACK = 7 * DAY;

const mod = (m: number) => ((m % 1440) + 1440) % 1440;

/** 끼니 시각이 규칙에 맞으면 null, 아니면 고칠 말 */
export function mealTimesError(t: unknown): string | null {
  if (!Array.isArray(t) || t.length !== 3 || !t.every((m) => Number.isInteger(m) && m >= 0 && m < 1440 && m % MEAL_STEP === 0)) return "끼니 시각을 다시 골라 주세요.";
  const lunch = mod(t[1] - t[0]);
  const dinner = mod(t[2] - t[1]);
  if (lunch < MEAL_GAPS.lunch[0] || lunch > MEAL_GAPS.lunch[1]) return "점심은 아침보다 4~7시간 뒤여야 해요.";
  if (dinner < MEAL_GAPS.dinner[0] || dinner > MEAL_GAPS.dinner[1]) return "저녁은 점심보다 4~9시간 뒤여야 해요.";
  return null;
}

/** 저장해 둔 끼니 시각(JSON). 없거나 틀렸으면 기본 시각 */
export function readMealTimes(raw: string | null | undefined): MealTimes {
  if (!raw) return DEFAULT_MEALS;
  try {
    const t = JSON.parse(raw) as unknown;
    return mealTimesError(t) ? DEFAULT_MEALS : (t as MealTimes);
  } catch {
    return DEFAULT_MEALS;
  }
}

const range = (from: number, to: number) => Array.from({ length: (to - from) / MEAL_STEP + 1 }, (_, i) => mod(from + i * MEAL_STEP));
/** 고를 수 있는 시각: 아침은 하루 어느 때나, 점심은 아침 4~7시간 뒤, 저녁은 점심 4~9시간 뒤 */
export const breakfastOptions = () => range(0, 1440 - MEAL_STEP);
export const lunchOptions = (breakfast: number) => range(breakfast + MEAL_GAPS.lunch[0], breakfast + MEAL_GAPS.lunch[1]);
export const dinnerOptions = (lunch: number) => range(lunch + MEAL_GAPS.dinner[0], lunch + MEAL_GAPS.dinner[1]);
/** 저녁에서 다음 아침까지(분) */
export const nightGap = (t: MealTimes) => mod(t[0] - t[2]);

/** 앞 끼니를 바꿨을 때: 뒤 끼니는 앞 끼니와의 간격을 지키며 고를 수 있는 시각 안으로 */
export function fitMealTimes(t: MealTimes): MealTimes {
  const near = (opts: number[], want: number, anchor: number) => {
    const gap = mod(want - anchor);
    return opts.reduce((best, o) => (Math.abs(mod(o - anchor) - gap) < Math.abs(mod(best - anchor) - gap) ? o : best), opts[0]);
  };
  const lunch = near(lunchOptions(t[0]), t[1], t[0]);
  const dinner = near(dinnerOptions(lunch), t[2], lunch);
  return [t[0], lunch, dinner];
}

/** 시각 말: 오전 8시, 오후 12시 30분 */
export function mealClock(m: number) {
  const h = Math.floor(mod(m) / 60);
  const min = mod(m) % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h < 12 ? "오전" : "오후"} ${h12}시${min ? ` ${min}분` : ""}`;
}

/** 시간 길이 말: 13시간 30분 */
export function hoursText(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}시간${m ? ` ${m}분` : ""}`;
}

/** t 뒤에 처음 오는 끼니(차리는 때와 몇 번째 끼니) */
export function nextMeal(times: MealTimes, t: number): { at: number; meal: Meal } {
  const midnight = Math.floor((t + KST) / DAY) * DAY - KST;
  let best: { at: number; meal: Meal } | null = null;
  for (let d = 0; d <= 1; d++)
    for (let i = 0; i < 3; i++) {
      const at = midnight + d * DAY + times[i] * MINUTE;
      if (at > t && (!best || at < best.at)) best = { at, meal: i as Meal };
    }
  return best!;
}

/** 식탁의 접시: 언제 차린 무슨 끼니이고, 아직 먹지 않은 사람(그 사람 접시가 남아 있다) */
export interface Plates {
  at: number;
  meal: Meal;
  who: string[];
}

/** 냉장고의 음식 하나: 남은 끼니(무슨 끼니였나) 또는 꽃잎으로 산 도시락, 넣은 때(음식을 하나하나 적기 전에 산 도시락은 0) */
export interface Food {
  kind: "meal" | "box";
  meal?: Meal;
  at: number;
}

/** 끼니의 흐름: 어디까지 셌나(t), 식탁의 접시, 냉장고의 음식(넣은 차례) */
export interface MealState {
  t: number;
  plates: Plates | null;
  food: Food[];
}

/** 식탁에서 치운 접시: 냉장고로 들어간 수와 상해서 버린 수 */
export interface MealEvent {
  at: number;
  meal: Meal;
  fridge: number;
  spoiled: number;
}

/**
 * now 까지 끼니를 흘린다. 차릴 때가 된 끼니마다 그때 둥지에 사는 사람 수만큼 접시를 놓고(식탁이 없으면 people 을 비워
 * 차리지 않는다), 차린 지 한 시간이 지난 접시는 냉장고 칸만큼 냉장고에 넣고 남는 것은 버린다.
 */
export function settleMeals(s: MealState, times: MealTimes, people: readonly string[], cap: number, now: number): { state: MealState; events: MealEvent[] } {
  let t = Math.max(s.t, now - LOOK_BACK);
  let plates = s.plates;
  const food = [...s.food];
  const events: MealEvent[] = [];
  const clear = (p: Plates) => {
    if (!p.who.length) return;
    const into = Math.min(Math.max(0, cap - food.length), p.who.length);
    const at = p.at + PLATE_MS;
    for (let k = 0; k < into; k++) food.push({ kind: "meal", meal: p.meal, at });
    events.push({ at, meal: p.meal, fridge: into, spoiled: p.who.length - into });
  };
  for (let next = nextMeal(times, t); next.at <= now; next = nextMeal(times, next.at)) {
    if (plates) clear(plates);
    plates = people.length ? { at: next.at, meal: next.meal, who: [...people] } : null;
    t = next.at;
  }
  if (plates && plates.at + PLATE_MS <= now) {
    clear(plates);
    plates = null;
  }
  return { state: { t, plates, food }, events };
}

/** 지금 식탁에 남은 접시(차린 지 한 시간이 지났으면 없다) */
export const platesNow = (p: Plates | null, now: number) => (p && p.who.length && now < p.at + PLATE_MS ? p : null);

/** 치운 접시들을 한 줄로: 점심 2접시는 냉장고에 넣었어요, 저녁 1접시는 냉장고가 꽉 차서 버렸어요 */
export function mealEventLine(events: readonly MealEvent[]) {
  const into = events.reduce((n, e) => n + e.fridge, 0);
  const lost = events.reduce((n, e) => n + e.spoiled, 0);
  if (!into && !lost) return null;
  const name = events.length === 1 ? MEAL_NAMES[events[0].meal] : "남은 밥";
  if (into && lost) return `${name} ${into}접시는 냉장고에 넣고, ${lost}접시는 냉장고가 꽉 차서 상했어요`;
  if (into) return `${name} ${into}접시를 냉장고에 넣었어요`;
  return `냉장고가 꽉 차서 ${name} ${lost}접시가 상했어요`;
}

/**
 * 적어 둔 냉장고 음식(JSON). 아직 적은 적이 없으면(NULL) 전부터 세어 온 도시락 수(legacy)만큼 언제 샀는지 모르는 도시락으로 본다.
 * 모양이 틀린 것은 버린다.
 */
export function readFood(raw: string | null | undefined, legacy = 0): Food[] {
  if (raw == null) return Array.from({ length: Math.max(0, legacy) }, () => ({ kind: "box" as const, at: 0 }));
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.flatMap((f): Food[] => {
      if (!f || typeof f !== "object" || typeof (f as Food).at !== "number") return [];
      const { kind, meal, at } = f as Food;
      if (kind === "box") return [{ kind, at }];
      if (kind === "meal" && (meal === 0 || meal === 1 || meal === 2)) return [{ kind, meal, at }];
      return [];
    });
  } catch {
    return [];
  }
}

/** 음식 이름: 남은 아침·남은 점심·남은 저녁, 도시락 */
export const foodName = (f: Pick<Food, "kind" | "meal">) => (f.kind === "box" ? "도시락" : `남은 ${MEAL_NAMES[f.meal ?? 0]}`);

/** 같은 음식인가(같은 끼니에 남은 두 접시처럼 똑같은 것은 어느 것을 꺼내도 같다) */
export const sameFood = (a: Food, b: Food) => a.kind === b.kind && (a.meal ?? null) === (b.meal ?? null) && a.at === b.at;

/** 꺼낼 음식의 자리: 고른 것이 있으면 그것(없어졌으면 -1), 고르지 않았으면 먼저 넣은 것 */
export function pickFood(food: readonly Food[], want?: Food | null) {
  if (want) return food.findIndex((f) => sameFood(f, want));
  return food.length ? 0 : -1;
}

/** 냉장고가 넣어 두는 음식 수(냉장고가 아니면 0) */
export const foodOf = (key: string) => itemDef(key)?.food ?? 0;

/** 방에 놓인 냉장고들의 칸을 합한 것 */
export const fridgeOf = (items: readonly { key: string; place: string }[]) => items.reduce((n, i) => n + (i.place === "room" ? foodOf(i.key) : 0), 0);
