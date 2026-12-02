// 하루 세 끼: 둥지를 만들 때 정한 아침·점심·저녁 시각마다 식탁에 한 사람 한 접시씩 밥이 차려진다. 냉장고의 음식(남은 끼니와 꽃잎으로
// 산 도시락)은 하나하나 무엇이고 언제 넣었는지 적어 두고(Food), 냉장고 시트에서 골라 비어 있는 접시에 차린다. 접시에 오른 음식은
// 언제든 먹는다(배가 불러도). 차린 지 한 시간 안에 먹지 않은 접시는 냉장고로 들어가고(냉장고에서 꺼내 차린 것은 그 음식 그대로),
// 냉장고가 꽉 찼으면 상해서 버린다. 새 끼니를 차릴 때 접시에 남아 있던 것도 그렇게 치운다. 서버는 읽을 때마다 지금까지 흐른 만큼
// 끼니를 흘려 적는다(worker/home.ts 의 tick). 화면과 시험도 같은 계산을 쓴다.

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

/** 냉장고의 음식 하나: 남은 끼니(무슨 끼니였나) 또는 꽃잎으로 산 도시락, 넣은 때(음식을 하나하나 적기 전에 산 도시락은 0) */
export interface Food {
  kind: "meal" | "box";
  meal?: Meal;
  at: number;
}

/** 식탁의 접시 하나(한 사람에 하나): 누구 몫인가, 무엇이 올랐나, 언제 올렸나(이때부터 한 시간), 냉장고에서 꺼내 차렸나 */
export interface Plate {
  who: string;
  food: Food;
  at: number;
  /** 냉장고에서 꺼내 차린 음식: 치우면 그 음식 그대로 냉장고로 돌아간다(끼니로 차린 것은 그 끼니의 남은 밥으로) */
  set?: boolean;
}

/** 끼니의 흐름: 어디까지 셌나(t), 식탁의 접시, 냉장고의 음식(넣은 차례) */
export interface MealState {
  t: number;
  plates: Plate[];
  food: Food[];
}

/** 식탁에서 치운 접시: 그때, 무엇(끼니 이름이나 음식 이름), 냉장고로 들어간 수와 상해서 버린 수 */
export interface MealEvent {
  at: number;
  name: string;
  fridge: number;
  spoiled: number;
}

/** 접시에 오른 것의 이름: 끼니로 차린 것은 '점심', 냉장고에서 꺼내 차린 것은 '남은 점심'·'도시락' */
export const plateName = (p: Pick<Plate, "food" | "set">) => (p.set ? foodName(p.food) : MEAL_NAMES[p.food.meal ?? 0]);

/**
 * now 까지 끼니를 흘린다. 차릴 때가 된 끼니마다 그때 둥지에 사는 사람마다 접시를 놓고(식탁이 없으면 people 을 비워 차리지
 * 않는다), 차린 지 한 시간이 지났거나 새 끼니에 자리를 내줄 접시는 치운다: 냉장고에 자리가 있으면 넣고(끼니는 그 끼니의 남은
 * 밥으로, 냉장고에서 꺼내 차린 것은 그 음식 그대로) 없으면 상해서 버린다.
 */
export function settleMeals(s: MealState, times: MealTimes, people: readonly string[], cap: number, now: number): { state: MealState; events: MealEvent[] } {
  let t = Math.max(s.t, now - LOOK_BACK);
  let plates = [...s.plates];
  const food = [...s.food];
  const events: MealEvent[] = [];
  const clear = (p: Plate, at: number) => {
    const into = food.length < cap;
    if (into) food.push(p.set ? p.food : { kind: "meal", meal: p.food.meal ?? 0, at });
    const name = plateName(p);
    const e = events.find((x) => x.at === at && x.name === name);
    if (e) {
      if (into) e.fridge++;
      else e.spoiled++;
    } else events.push({ at, name, fridge: into ? 1 : 0, spoiled: into ? 0 : 1 });
  };
  const byTime = (a: Plate, b: Plate) => a.at - b.at;
  for (let next = nextMeal(times, t); next.at <= now; next = nextMeal(times, next.at)) {
    // 그 끼니 전에 한 시간이 지난 접시는 그때, 아직이면 새 끼니를 차릴 때 치운다
    for (const p of [...plates].sort(byTime)) clear(p, Math.min(p.at + PLATE_MS, next.at));
    plates = people.map((who) => ({ who, food: { kind: "meal" as const, meal: next.meal, at: next.at }, at: next.at }));
    t = next.at;
  }
  const keep: Plate[] = [];
  for (const p of [...plates].sort(byTime)) {
    if (p.at + PLATE_MS <= now) clear(p, p.at + PLATE_MS);
    else keep.push(p);
  }
  return { state: { t, plates: keep, food }, events };
}

/** 지금 식탁에 남은 접시(차린 지 한 시간이 지난 것은 뺀다) */
export const platesNow = (plates: readonly Plate[], now: number) => plates.filter((p) => now < p.at + PLATE_MS);

/**
 * 적어 둔 접시(JSON). 사람마다 한 접시인 목록이고, 예전 모양({at, meal, who: 아직 먹지 않은 사람})이면 그 사람들마다 그 끼니의
 * 접시로 읽는다. 모양이 틀린 것은 버린다.
 */
export function readPlates(raw: string | null | undefined): Plate[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v))
      return v.flatMap((p): Plate[] => {
        const food = p && typeof p === "object" ? readFood(JSON.stringify([(p as Plate).food]))[0] : undefined;
        if (!food || typeof (p as Plate).who !== "string" || typeof (p as Plate).at !== "number") return [];
        return [{ who: (p as Plate).who, food, at: (p as Plate).at, ...((p as Plate).set ? { set: true } : {}) }];
      });
    const old = v as { at?: unknown; meal?: unknown; who?: unknown };
    if (old && typeof old.at === "number" && Array.isArray(old.who) && (old.meal === 0 || old.meal === 1 || old.meal === 2)) {
      const at = old.at;
      const meal = old.meal;
      return old.who.filter((w): w is string => typeof w === "string").map((who) => ({ who, food: { kind: "meal" as const, meal, at }, at }));
    }
    return [];
  } catch {
    return [];
  }
}

/** 치운 접시들을 한 줄로: 점심 2접시는 냉장고에 넣었어요, 저녁 1접시는 냉장고가 꽉 차서 버렸어요 */
export function mealEventLine(events: readonly MealEvent[]) {
  const into = events.reduce((n, e) => n + e.fridge, 0);
  const lost = events.reduce((n, e) => n + e.spoiled, 0);
  if (!into && !lost) return null;
  const name = events.length === 1 ? events[0].name : "남은 밥";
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
