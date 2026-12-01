import { describe, expect, it } from "vitest";
import { STARTER } from "../shared/catalog";
import { boxesOf, canDress, holdsOf, insideOf, loose, roomiest, type Holdable } from "../shared/storage";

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
