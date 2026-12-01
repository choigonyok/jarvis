import { describe, expect, it } from "vitest";
import { STARTER } from "../shared/catalog";
import { boxesOf, canDress, closetFits, closetOf, DRESSING, hangsOf, holdsOf, insideOf, isDressing, isGarment, loose, roomiest, type Holdable } from "../shared/storage";

const room = (id: string, key: string): Holdable => ({ id, key, place: "room" });
const kept = (id: string, key: string, inside: string | null): Holdable => ({ id, key, place: "storage", inside });

describe("수납 가구", () => {
  it("칸 수는 가구마다 정해져 있고, 수납 가구가 아니면 0", () => {
    expect(holdsOf("dresser")).toBe(8);
    expect(holdsOf("table_side")).toBe(2);
    expect(holdsOf("bed_wood")).toBe(0);
  });

  it("방에 놓인 수납 가구마다 넣은 수를 센다(넣어 둔 수납 가구는 세지 않는다)", () => {
    const items = [room("d", "dresser"), room("s", "table_side"), kept("a", "cushion", "d"), kept("b", "easel", "d"), kept("c", "chair_wood", "s"), kept("x", "drawer_tall", "d")];
    expect(boxesOf(items)).toEqual([
      { id: "d", key: "dresser", holds: 8, used: 3 },
      { id: "s", key: "table_side", holds: 2, used: 1 },
    ]);
    expect(insideOf(items, "d").map((i) => i.id)).toEqual(["a", "b", "x"]);
  });

  it("새로 들어오는 물건은 빈 칸이 가장 많은 수납 가구로, 다 차면 없다", () => {
    const items = [room("d", "dresser"), room("s", "table_side"), kept("a", "cushion", "s")];
    expect(roomiest(items)?.id).toBe("d");
    expect(roomiest(items, "d")?.id).toBe("s");
    const full = [room("s", "table_side"), kept("a", "cushion", "s"), kept("b", "easel", "s")];
    expect(roomiest(full)).toBeNull();
    expect(roomiest([room("bed", "bed_wood")])).toBeNull();
  });

  it("어느 수납 가구에도 들지 않은 넣어 둔 물건(가구가 방에 없거나 가구를 모를 때)", () => {
    const items = [room("d", "dresser"), kept("a", "cushion", "d"), kept("b", "easel", null), kept("c", "chair_wood", "gone")];
    expect(loose(items).map((i) => i.id)).toEqual(["b", "c"]);
  });

  it("옷은 옷장·옷걸이 스탠드·행거가 방에 있어야 갈아입는다", () => {
    expect(canDress([room("w", "wardrobe")])).toBe(true);
    expect(canDress([room("r", "coat_rack")])).toBe(true);
    expect(canDress([room("h", "hanger_rack")])).toBe(true);
    expect(canDress([kept("r", "coat_rack", "d"), room("d", "dresser")])).toBe(false);
    expect(canDress([room("d", "dresser")])).toBe(false);
  });

  it("처음 둥지에는 서랍장과 옷걸이 스탠드가 있다", () => {
    const items = STARTER.map((s, i) => room(`s${i}`, s.key));
    expect(boxesOf(items).map((b) => b.key)).toEqual(["dresser"]);
    expect(canDress(items)).toBe(true);
  });
});

describe("옷 자리", () => {
  it("옷 가구마다 걸 수 있는 벌 수: 옷장 12, 행거 8, 옷걸이 스탠드 4. 옷 가구만 옷을 갈아입게 한다", () => {
    expect([hangsOf("wardrobe"), hangsOf("hanger_rack"), hangsOf("coat_rack"), hangsOf("dresser")]).toEqual([12, 8, 4, 0]);
    expect([...DRESSING].sort()).toEqual(["coat_rack", "hanger_rack", "wardrobe"]);
    expect(isDressing("wardrobe") && !isDressing("dresser")).toBe(true);
  });
  it("방에 놓인 옷 가구만 센다(넣어 둔 옷장은 옷을 걸지 않는다)", () => {
    expect(closetOf([room("a", "wardrobe"), room("b", "coat_rack"), kept("c", "hanger_rack", "a"), room("d", "dresser")])).toBe(16);
    expect(closetOf(STARTER.map((s, i) => room(`s${i}`, s.key)))).toBe(4);
    expect(closetOf([])).toBe(0);
  });
  it("자리를 차지하는 옷: 입는 것 중 누구나 가진 것이 아닌 것(캐릭터·색·기본 잠옷·우비·패딩은 빼고)", () => {
    expect(["hat_cap", "glasses_alien", "outfit_santa", "outfit_heart_l", "hood_rabbit"].every(isGarment)).toBe(true);
    expect(["char_bear", "color_lemon", "color_cream", "outfit_pj_stripe", "outfit_rain_yellow", "hood_bear", "no_such_wear"].some(isGarment)).toBe(false);
  });
  it("n 벌을 더 걸 수 있나", () => {
    expect(closetFits({ hangs: 4, used: 3 })).toBe(true);
    expect(closetFits({ hangs: 4, used: 4 })).toBe(false);
    expect(closetFits({ hangs: 12, used: 11 }, 2)).toBe(false);
    expect(closetFits({ hangs: 12, used: 10 }, 2)).toBe(true);
  });
});
