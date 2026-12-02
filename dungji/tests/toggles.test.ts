import { describe, expect, it } from "vitest";
import { ITEMS } from "../shared/catalog";
import { MEAL_TABLES } from "../shared/essentials";
import { holdsOf, isDressing } from "../shared/storage";
import { isOn, toggleOf, TOGGLES } from "../shared/toggles";

/** 누르면 하는 일이 따로 있는 물건: 앉기·눕기, 우편함, 사진 액자, 창밖 보기, 끼니를 차리는 식탁(가서 내 접시를 먹는다), 냉장고(음식 시트) */
const SEATS = ["bed_wood", "bed_single", "bed_bunk", "futon", "sofa_two", "sofa_corner", "armchair", "beanbag", "rocking_chair", "stool", "bench", "gaming_chair", "swing_chair", "chair_wood", "cushion"];
const OWN_ACTION = ["mailbox", "wall_photo", "wall_window", "wall_round_window", "wall_window_tall", "wall_window_wide", ...MEAL_TABLES, "fridge_mini", "fridge_big"];

describe("누르면 켜고 끄는 물건", () => {
  it("표의 물건은 모두 상점 목록에 있다", () => {
    for (const key of Object.keys(TOGGLES)) expect(ITEMS.some((i) => i.key === key), key).toBe(true);
  });

  it("바닥 장식·화분·어항·앉는 가구·수납·옷 가구·제 일이 있는 물건 말고는 모두 켜고 끈다", () => {
    const left: string[] = [];
    for (const def of ITEMS) {
      const other = def.under || def.kind === "plant" || def.kind === "tank" || SEATS.includes(def.key) || holdsOf(def.key) > 0 || isDressing(def.key) || OWN_ACTION.includes(def.key);
      if (other) expect(toggleOf(def.key), `${def.key} 는 따로 하는 일이 있다`).toBeNull();
      else if (!toggleOf(def.key)) left.push(def.key);
    }
    expect(left).toEqual([]);
  });

  it("켜짐: 누른 적 있으면 그대로, 없으면 불빛만 밤에 켜져 있다", () => {
    expect(isOn("lamp_floor", null, true)).toBe(true);
    expect(isOn("lamp_floor", null, false)).toBe(false);
    expect(isOn("lamp_floor", 0, true)).toBe(false);
    expect(isOn("lamp_floor", 1, false)).toBe(true);
    expect(isOn("tv_stand", null, true)).toBe(false);
    expect(isOn("tv_stand", 1, false)).toBe(true);
    expect(isOn("sofa_two", 1, true)).toBe(false);
  });
});
