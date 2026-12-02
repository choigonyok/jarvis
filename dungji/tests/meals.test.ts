import { describe, expect, it } from "vitest";
import { STARTER } from "../shared/catalog";
import { BEDS, ESSENTIALS, lastEssential, lastEssentialText, MEAL_TABLES } from "../shared/essentials";
import { cleanOf, happyOf, happyPetals } from "../shared/goods";
import {
  DEFAULT_MEALS,
  dinnerOptions,
  fitMealTimes,
  foodName,
  fridgeOf,
  lunchOptions,
  mealClock,
  mealEventLine,
  mealTimesError,
  nextMeal,
  nightGap,
  pickFood,
  PLATE_MS,
  plateName,
  platesNow,
  readFood,
  readPlates,
  readMealTimes,
  settleMeals,
  type Food,
  type MealTimes,
  type Plate,
} from "../shared/meals";
import { buildWorld } from "../src/life/spots";

/** 한국 시각 2026-12-02 의 h 시(분은 m) */
const kst = (h: number, m = 0, day = 2) => Date.UTC(2026, 11, day, h - 9, m);

describe("끼니 시각", () => {
  it("아침→점심 4~7시간, 점심→저녁 4~9시간, 저녁→아침은 그 나머지(8~16시간)", () => {
    expect(mealTimesError(DEFAULT_MEALS)).toBeNull();
    expect(mealTimesError([480, 690, 1110])).toMatch(/점심/); // 3시간 30분
    expect(mealTimesError([480, 930, 1200])).toMatch(/점심/); // 7시간 30분
    expect(mealTimesError([480, 720, 930])).toMatch(/저녁/); // 3시간 30분
    expect(mealTimesError([480, 720, 1290])).toMatch(/저녁/); // 9시간 30분
    expect(mealTimesError([480, 725, 1110])).not.toBeNull(); // 30분 단위가 아니다
    expect(mealTimesError("8,12,18")).not.toBeNull();
    // 자정을 넘겨도 된다(밤에 일하는 사람)
    expect(mealTimesError([1320, 120, 480])).toBeNull();
    // 고를 수 있는 모든 시각에서 저녁→아침은 8~16시간
    for (const b of [0, 300, 480, 1200, 1410])
      for (const l of lunchOptions(b))
        for (const d of dinnerOptions(l)) {
          const t: MealTimes = [b, l, d];
          expect(mealTimesError(t)).toBeNull();
          expect(nightGap(t)).toBeGreaterThanOrEqual(480);
          expect(nightGap(t)).toBeLessThanOrEqual(960);
        }
  });

  it("앞 끼니를 바꾸면 뒤 끼니가 고를 수 있는 시각 안으로 옮겨 간다", () => {
    const t = fitMealTimes([720, 750, 1110]); // 아침을 정오로: 점심·저녁이 뒤로
    expect(mealTimesError(t)).toBeNull();
    expect(t[0]).toBe(720);
    expect(lunchOptions(720)).toContain(t[1]);
    expect(dinnerOptions(t[1])).toContain(t[2]);
    expect(fitMealTimes(DEFAULT_MEALS)).toEqual(DEFAULT_MEALS);
  });

  it("저장한 값이 틀렸으면 기본 시각, 시각 말", () => {
    expect(readMealTimes(null)).toEqual(DEFAULT_MEALS);
    expect(readMealTimes("[1,2,3]")).toEqual(DEFAULT_MEALS);
    expect(readMealTimes("[420,720,1080]")).toEqual([420, 720, 1080]);
    expect(mealClock(480)).toBe("오전 8시");
    expect(mealClock(750)).toBe("오후 12시 30분");
    expect(mealClock(0)).toBe("오전 12시");
  });

  it("다음 끼니는 한국 시각으로 센다", () => {
    expect(nextMeal(DEFAULT_MEALS, kst(7, 59))).toEqual({ at: kst(8), meal: 0 });
    expect(nextMeal(DEFAULT_MEALS, kst(8))).toEqual({ at: kst(12, 30), meal: 1 });
    expect(nextMeal(DEFAULT_MEALS, kst(20))).toEqual({ at: kst(8, 0, 3), meal: 0 });
  });
});

describe("끼니 흘리기", () => {
  const people = ["a", "b"];
  const start = { t: kst(7), plates: [] as Plate[], food: [] as Food[] };
  const boxes = (n: number): Food[] => Array.from({ length: n }, (_, k) => ({ kind: "box", at: kst(7) - k }));
  /** 끼니로 차린 접시(그 끼니의 밥) */
  const served = (who: string, meal: 0 | 1 | 2, at: number): Plate => ({ who, food: { kind: "meal", meal, at }, at });

  it("끼니 때가 되면 한 사람 한 접시, 한 시간 안에는 식탁에 그대로", () => {
    const { state, events } = settleMeals(start, DEFAULT_MEALS, people, 4, kst(8, 30));
    expect(state.plates).toEqual([served("a", 0, kst(8)), served("b", 0, kst(8))]);
    expect(events).toEqual([]);
    expect(platesNow(state.plates, kst(8, 30))).toHaveLength(2);
    expect(platesNow(state.plates, kst(8) + PLATE_MS)).toEqual([]);
    expect(plateName(state.plates[0])).toBe("아침");
  });

  it("한 시간 안에 안 먹은 접시는 냉장고로, 냉장고가 꽉 차면 상해서 버린다", () => {
    const ate = { t: kst(8), plates: [served("b", 0, kst(8))], food: [] };
    let r = settleMeals(ate, DEFAULT_MEALS, people, 4, kst(9, 1));
    expect(r.state.plates).toEqual([]);
    expect(r.state.food).toEqual([{ kind: "meal", meal: 0, at: kst(9) }]);
    expect(r.events).toEqual([{ at: kst(9), name: "아침", fridge: 1, spoiled: 0 }]);
    expect(mealEventLine(r.events)).toBe("아침 1접시를 냉장고에 넣었어요");
    // 냉장고에 한 칸만 남았다: 한 접시는 넣고 한 접시는 버린다
    r = settleMeals({ t: kst(8), plates: [served("a", 0, kst(8)), served("b", 0, kst(8))], food: boxes(3) }, DEFAULT_MEALS, people, 4, kst(10));
    expect(r.state.food).toHaveLength(4);
    expect(r.state.food[3]).toEqual({ kind: "meal", meal: 0, at: kst(9) });
    expect(r.events[0]).toMatchObject({ fridge: 1, spoiled: 1 });
    expect(mealEventLine(r.events)).toMatch(/1접시는 냉장고에 넣고, 1접시는/);
  });

  it("냉장고에서 꺼내 차린 음식은 한 시간 뒤 그 음식 그대로 냉장고로 돌아간다", () => {
    const box: Food = { kind: "box", at: kst(7) };
    const set: Plate = { who: "a", food: box, at: kst(9), set: true };
    expect(plateName(set)).toBe("도시락");
    let r = settleMeals({ t: kst(8), plates: [set], food: [] }, DEFAULT_MEALS, people, 4, kst(9, 30));
    expect(r.state.plates).toEqual([set]);
    r = settleMeals({ t: kst(8), plates: [set], food: [] }, DEFAULT_MEALS, people, 4, kst(10, 1));
    expect(r.state.plates).toEqual([]);
    expect(r.state.food).toEqual([box]);
    expect(mealEventLine(r.events)).toBe("도시락 1접시를 냉장고에 넣었어요");
  });

  it("새 끼니를 차릴 때 접시에 남은 것(차린 음식)은 치우고 끼니를 올린다", () => {
    // 12시에 남은 아침을 차렸는데 12시 30분에 점심이 온다: 남은 아침은 냉장고로, 둘의 접시에 점심
    const left: Food = { kind: "meal", meal: 0, at: kst(9) };
    const r = settleMeals({ t: kst(8), plates: [{ who: "a", food: left, at: kst(12), set: true }], food: [] }, DEFAULT_MEALS, people, 4, kst(12, 40));
    expect(r.state.plates).toEqual([served("a", 1, kst(12, 30)), served("b", 1, kst(12, 30))]);
    expect(r.state.food).toEqual([left]);
    expect(r.events).toEqual([{ at: kst(12, 30), name: "남은 아침", fridge: 1, spoiled: 0 }]);
  });

  it("오래 비웠으면 끼니마다 차리고 치운다(냉장고가 차면 나머지는 상한다)", () => {
    const r = settleMeals(start, DEFAULT_MEALS, people, 4, kst(8, 30, 3));
    // 2일 아침·점심·저녁, 3일 아침: 3일 아침은 아직 한 시간 안이라 식탁에
    expect(r.state.plates).toEqual([served("a", 0, kst(8, 0, 3)), served("b", 0, kst(8, 0, 3))]);
    expect(r.events).toHaveLength(3);
    // 넣은 차례대로: 아침 둘, 점심 둘(저녁은 자리가 없어 상했다)
    expect(r.state.food.map(foodName)).toEqual(["남은 아침", "남은 아침", "남은 점심", "남은 점심"]);
    expect(r.events.reduce((n, e) => n + e.spoiled, 0)).toBe(2);
    expect(mealEventLine(r.events)).toMatch(/^남은 밥/);
  });

  it("식탁이 없으면(사는 사람이 없는 것처럼) 차리지 않는다", () => {
    const r = settleMeals(start, DEFAULT_MEALS, [], 4, kst(13));
    expect(r.state.plates).toEqual([]);
    expect(r.state.food).toEqual([]);
    expect(r.state.t).toBe(kst(12, 30));
  });

  it("적어 둔 접시: 예전 모양(끼니 하나와 아직 안 먹은 사람)도 사람마다 접시로 읽는다, 틀린 것은 버린다", () => {
    expect(readPlates(JSON.stringify({ at: 5, meal: 1, who: ["a", "b"] }))).toEqual([served("a", 1, 5), served("b", 1, 5)]);
    expect(readPlates(JSON.stringify([{ who: "a", food: { kind: "box", at: 3 }, at: 9, set: true }, { who: "b", food: { kind: "cake" }, at: 1 }, { food: { kind: "box", at: 1 }, at: 1 }]))).toEqual([
      { who: "a", food: { kind: "box", at: 3 }, at: 9, set: true },
    ]);
    expect(readPlates(null)).toEqual([]);
    expect(readPlates("nope")).toEqual([]);
  });

  it("냉장고 음식: 적기 전이면 세어 온 수만큼 도시락, 틀린 것은 버린다", () => {
    expect(readFood(null, 2)).toEqual([
      { kind: "box", at: 0 },
      { kind: "box", at: 0 },
    ]);
    expect(readFood(null)).toEqual([]);
    expect(readFood("[]", 3)).toEqual([]);
    expect(readFood('[{"kind":"meal","meal":2,"at":5},{"kind":"meal","meal":7,"at":1},{"kind":"cake","at":1},{"kind":"box"},{"kind":"box","at":9,"x":1}]')).toEqual([
      { kind: "meal", meal: 2, at: 5 },
      { kind: "box", at: 9 },
    ]);
    expect(readFood("not json")).toEqual([]);
    expect(foodName({ kind: "meal", meal: 1 })).toBe("남은 점심");
    expect(foodName({ kind: "box" })).toBe("도시락");
  });

  it("꺼낼 음식: 고른 것, 고르지 않았으면 먼저 넣은 것", () => {
    const food: Food[] = [
      { kind: "box", at: 0 },
      { kind: "meal", meal: 1, at: 10 },
      { kind: "meal", meal: 1, at: 10 },
    ];
    expect(pickFood(food)).toBe(0);
    expect(pickFood(food, { kind: "meal", meal: 1, at: 10 })).toBe(1);
    expect(pickFood(food, { kind: "meal", meal: 2, at: 10 })).toBe(-1);
    expect(pickFood([])).toBe(-1);
  });

  it("냉장고 칸은 방에 놓인 냉장고만 센다", () => {
    expect(fridgeOf([{ key: "fridge_mini", place: "room" }, { key: "fridge_big", place: "room" }, { key: "fridge_big", place: "storage" }])).toBe(12);
    expect(fridgeOf([{ key: "dresser", place: "room" }])).toBe(0);
  });
});

describe("필수 가구", () => {
  const room = (keys: string[]) => keys.map((key, i) => ({ id: `i${i}`, key, place: "room" }));

  it("종류마다 방에 하나 남은 것은 뺄 수 없다", () => {
    const items = room(["table_dining", "fridge_mini", "bed_wood", "dresser", "coat_rack", "sofa_two"]);
    expect(lastEssential(items, "i0")?.kind).toBe("table");
    expect(lastEssential(items, "i1")?.kind).toBe("fridge");
    expect(lastEssential(items, "i2")?.kind).toBe("bed");
    expect(lastEssential(items, "i3")?.kind).toBe("box");
    expect(lastEssential(items, "i4")?.kind).toBe("closet");
    expect(lastEssential(items, "i5")).toBeNull();
    expect(lastEssentialText(ESSENTIALS[0])).toBe("식탁은 방에 하나는 있어야 해요. 끼니마다 밥을 차려요.");
    expect(lastEssentialText(ESSENTIALS[1])).toMatch(/^냉장고는/);
  });

  it("같은 종류가 방에 또 있으면 뺄 수 있다(넣어 둔 것은 세지 않는다)", () => {
    const items = [...room(["table_dining", "table_round", "fridge_mini", "dresser", "table_side"]), { id: "s", key: "fridge_big", place: "storage" }];
    expect(lastEssential(items, "i0")).toBeNull();
    expect(lastEssential(items, "i2")?.kind).toBe("fridge");
    expect(lastEssential(items, "i3")).toBeNull(); // 협탁도 수납 가구
    expect(lastEssential(items, "s")).toBeNull(); // 이미 넣어 둔 것
  });

  it("처음 방에는 필수 가구가 다 있다, 잠자리는 눕는 자리가 있는 것", () => {
    const items = STARTER.map((s, i) => ({ id: `s${i}`, key: s.key, place: "room" }));
    for (const e of ESSENTIALS) expect(items.some((i) => e.is(i.key)), e.kind).toBe(true);
    const world = buildWorld(7, STARTER.map((s, i) => ({ id: `s${i}`, key: s.key, x: s.x, y: s.y, turn: s.turn ?? 0, wall: s.wall ?? null })));
    expect(world.spots.some((s) => s.key === "table_dining")).toBe(false);
    for (const key of BEDS) {
      const w = buildWorld(6, [{ id: "b", key, x: 1, y: 1, turn: 0, wall: null }]);
      expect(w.spots.some((s) => s.act === "sleep"), key).toBe(true);
    }
    expect(MEAL_TABLES).toContain("table_dining");
  });
});

describe("행복도", () => {
  it("배부름·깨끗함(몸과 방 청결도의 평균)·즐거움의 평균", () => {
    expect(cleanOf(80, 40)).toBe(60);
    expect(happyOf(100, 100, 100, 100)).toBe(100);
    expect(happyOf(60, 80, 40, 30)).toBe(50);
    expect(happyOf(60, 80, 40, 90)).toBe(70);
    expect(happyOf(0, 0, 0, 0)).toBe(0);
  });

  it("오전 10시의 꽃잎은 평균의 십의 자리(0~10개)", () => {
    const table: [number, number][] = [
      [0, 0],
      [9.99, 0],
      [10, 1],
      [19.4, 1],
      [55, 5],
      [79.996, 8],
      [89.6, 8],
      [90, 9],
      [99.9, 9],
      [100, 10],
    ];
    for (const [avg, petals] of table) expect(happyPetals(avg), String(avg)).toBe(petals);
  });
});
