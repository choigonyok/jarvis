import { describe, expect, it } from "vitest";
import {
  daysToBirthday,
  elo,
  goodOf,
  isBirthday,
  occasionOn,
  onSale,
  passLevel,
  peddlerStock,
  priceLine,
  seasonGoods,
  seasonKey,
  seasonLastDay,
  tagLine,
  themeOf,
  weekKey,
  weekLastDay,
  winterOf,
} from "../shared/goods";
import { DEFAULT_OUTFITS, lookProblem, outfitNow, pairDone, pairOther, readLook, situationOf } from "../shared/look";

/** 한국 시각 그날 정오 */
const kst = (day: string) => Date.parse(`${day}T12:00:00+09:00`);

describe("시즌", () => {
  it("시즌 물건은 그 달에만, 장수·기념일·집들이 것은 상점에 없다", () => {
    expect(onSale("fireplace", kst("2026-12-01"))).toBe(true);
    expect(onSale("fireplace", kst("2027-01-01"))).toBe(false);
    expect(onSale("newyear_table", kst("2027-01-15"))).toBe(true);
    expect(onSale("snowman", kst("2026-12-01"))).toBe(false);
    expect(onSale("balloons", kst("2026-12-01"))).toBe(false);
    expect(onSale("trophy", kst("2026-12-01"))).toBe(false);
    expect(onSale("outfit_santa", kst("2026-12-24"))).toBe(true);
    expect(onSale("outfit_santa", kst("2026-11-30"))).toBe(false);
    expect(onSale("outfit_pj_stripe", kst("2026-12-01"))).toBe(false);
    expect(onSale("sofa_two", kst("2026-12-01"))).toBe(true);
  });

  it("달의 키와 마지막 날(한국 시각)", () => {
    expect(seasonKey(Date.parse("2026-11-30T15:30:00Z"))).toBe("2026-12");
    expect(seasonLastDay(kst("2026-02-03"))).toBe("2026-02-28");
    expect(seasonGoods(12)).toEqual(expect.arrayContaining(["fireplace", "wall_stocking", "outfit_santa"]));
  });

  it("값 한 줄: 별로 파는 것은 별", () => {
    expect(priceLine(goodOf("fireplace")!)).toBe("별 50");
    expect(priceLine(goodOf("sofa_two")!)).toBe("꽃잎 180");
    expect(goodOf("motion_lap")?.stars).toBe(60);
    expect(goodOf("nope")).toBeNull();
  });
});

describe("시즌 패스", () => {
  it("100점마다 한 단계, 10단계까지", () => {
    expect(passLevel(0)).toBe(0);
    expect(passLevel(99)).toBe(0);
    expect(passLevel(250)).toBe(2);
    expect(passLevel(5000)).toBe(10);
    expect(passLevel(-5)).toBe(0);
  });
});

describe("날씨 장수", () => {
  it("비·눈 오는 날만, 둥지마다 하루 동안 같은 물건 둘", () => {
    expect(peddlerStock("2026-12-01", "c1", "clear")).toEqual([]);
    const a = peddlerStock("2026-12-01", "c1", "rain");
    expect(a).toHaveLength(2);
    expect(peddlerStock("2026-12-01", "c1", "rain")).toEqual(a);
    expect(a.every((k) => ["umbrella_stand", "rain_boots", "wall_rainbow"].includes(k))).toBe(true);
    expect(peddlerStock("2026-12-01", "c1", "storm")).toEqual(a);
  });
  it("첫눈 오는 날에는 눈사람을 꼭 가져온다", () => {
    for (const id of ["a", "b", "c", "d", "e", "f"]) expect(peddlerStock("2026-12-01", id, "snow", true)).toContain("snowman");
  });
  it("겨울은 11월부터 다음 해 3월까지", () => {
    expect(winterOf("2026-11-20")).toBe(2026);
    expect(winterOf("2027-02-01")).toBe(2026);
  });
});

describe("주제 집들이", () => {
  it("한국 시각 월요일에 시작하는 ISO 주", () => {
    expect(weekKey(kst("2026-12-01"))).toBe("2026-W49");
    expect(weekKey(kst("2026-11-30"))).toBe("2026-W49");
    expect(weekKey(Date.parse("2026-11-29T15:30:00Z"))).toBe("2026-W49"); // 한국 시각 월요일 0시 30분
    expect(weekKey(kst("2027-01-01"))).toBe("2026-W53");
    expect(weekLastDay(kst("2026-12-01"))).toBe("2026-12-06");
  });
  it("주마다 주제가 정해져 있다", () => {
    expect(themeOf("2026-W49")).toBe(themeOf("2026-W49"));
    expect(themeOf("2026-W49")).not.toBe(themeOf("2026-W50"));
  });
  it("엘로: 고른 방은 오르고 다른 방은 내린다(합은 같다)", () => {
    const [w, l] = elo(1000, 1000);
    expect(w).toBe(1012);
    expect(l).toBe(988);
    const [w2] = elo(1200, 1000);
    expect(w2 - 1200).toBeLessThan(12);
  });
});

describe("선물 꼬리표", () => {
  it("둘의 기념일, 받는 사람의 생일, 모두의 날", () => {
    expect(occasionOn("2026-03-10", "2025-12-01", null)).toBe("100일");
    expect(occasionOn("2026-05-05", null, "05-05")).toBe("생일");
    expect(occasionOn("2026-12-25", null, null)).toBe("크리스마스");
    expect(occasionOn("2026-06-07", null, null)).toBeNull();
  });
  it("받침에 맞춘 한 줄", () => {
    expect(tagLine("바다", "100일")).toBe("바다가 100일에 준 것");
    expect(tagLine("하늘", null)).toBe("하늘이 준 것");
  });
  it("생일", () => {
    expect(isBirthday("02-29")).toBe(true);
    expect(isBirthday("02-30")).toBe(false);
    expect(isBirthday("1-1")).toBe(false);
    expect(daysToBirthday("12-04", "2026-12-01")).toBe(3);
    expect(daysToBirthday("12-01", "2026-12-01")).toBe(0);
    expect(daysToBirthday("01-02", "2026-12-31")).toBe(2);
  });
});

describe("옷(상황복·짝 옷)", () => {
  it("밤 10시~아침 7시는 밤, 아니면 눈·비, 아니면 평소", () => {
    expect(situationOf(23, "snow")).toBe("night");
    expect(situationOf(6, null)).toBe("night");
    expect(situationOf(12, "snow")).toBe("snow");
    expect(situationOf(12, "storm")).toBe("rain");
    expect(situationOf(12, "cloudy")).toBe("day");
  });
  it("그 상황의 옷이 없으면 평소 옷", () => {
    const outfits = { day: "outfit_santa", night: "outfit_pj_star", rain: null, snow: null };
    expect(outfitNow({ outfits }, "night")).toBe("outfit_pj_star");
    expect(outfitNow({ outfits }, "rain")).toBe("outfit_santa");
    expect(outfitNow({ outfits: DEFAULT_OUTFITS }, "day")).toBeNull();
    expect(outfitNow({ outfits: DEFAULT_OUTFITS }, "rain")).toBe("outfit_rain_yellow");
  });
  it("저장된 모습: 모르는 옷은 처음 옷, 고르지 않음(null)은 그대로", () => {
    const look = readLook(JSON.stringify({ hood: "hood_bear", color: "color_cream", outfits: { night: null, rain: "hat_cap" } }), 0);
    expect(look.outfits).toEqual({ day: null, night: null, rain: "outfit_rain_yellow", snow: "outfit_snow_red" });
  });
  it("짝 옷: 한 벌씩 입어야 완성", () => {
    expect(pairOther("outfit_ketchup")).toBe("outfit_mustard");
    expect(pairOther("outfit_santa")).toBeNull();
    expect(pairDone("outfit_heart_l", "outfit_heart_r")).toBe("heart");
    expect(pairDone("outfit_heart_l", "outfit_heart_l")).toBeNull();
    expect(pairDone("outfit_ketchup", null)).toBeNull();
  });
  it("입으려면 가진 옷이어야 한다(누구나 가진 잠옷·우비·패딩은 된다)", () => {
    const base = { char: "char_bear", hood: "hood_bear", color: "color_cream", hat: null, glasses: null };
    expect(lookProblem({ ...base, outfits: { day: null, night: "outfit_pj_stripe", rain: null, snow: null } }, new Set())).toBeNull();
    expect(lookProblem({ ...base, outfits: { day: "outfit_ketchup", night: null, rain: null, snow: null } }, new Set())).toMatch(/옷/);
    expect(lookProblem({ ...base, outfits: { day: "outfit_ketchup", night: null, rain: null, snow: null } }, new Set(["outfit_ketchup"]))).toBeNull();
  });
});
