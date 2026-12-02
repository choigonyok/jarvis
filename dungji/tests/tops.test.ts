import { describe, expect, it } from "vitest";
import { itemDef } from "../shared/catalog";
import { baseOf, carried, findSpot, fitsFloor, perchAt, perches, type Placed } from "../shared/rules";
import { BASES, CEILING, PROP_KEYS, SURFACE_KEYS, TOPS } from "../shared/tops";
import { approachCells, buildWorld } from "../src/life/spots";
import { measureAll, topsSource } from "../src/room/tops-measure";

describe("가구 윗면과 소품 받침(그림에서 잰 값)", () => {
  it("shared/tops-data.ts 가 지금 그림에서 잰 값과 같다(그림을 고쳤으면 `npx vitest run tests/tops.test.ts -u` 로 다시 적는다)", async () => {
    await expect(topsSource(measureAll())).toMatchFileSnapshot("../shared/tops-data.ts");
  });

  it("윗면 가구와 소품은 상점의 바닥 물건이고 서로 겹치지 않는다", () => {
    for (const key of SURFACE_KEYS) {
      const def = itemDef(key);
      expect(def?.kind, key).toBe("floor");
      expect(def?.under, key).toBeFalsy();
      expect(TOPS[key]?.cells.length, `${key} 에 소품을 올릴 칸이 없다`).toBeGreaterThan(0);
    }
    for (const key of PROP_KEYS) {
      const def = itemDef(key);
      expect(def?.kind, key).toBe("floor");
      expect([def?.w, def?.d], `${key} 는 1×1 이어야 한다`).toEqual([1, 1]);
      expect(BASES[key], key).toBeDefined();
      expect((SURFACE_KEYS as readonly string[]).includes(key), key).toBe(false);
    }
  });

  it("윗면은 칸 안에 있고, 높이는 그림의 높이(catalog h)를 넘지 않는다", () => {
    for (const key of SURFACE_KEYS) {
      const def = itemDef(key)!;
      for (const c of TOPS[key].cells) {
        expect(c.rect[0], key).toBeGreaterThanOrEqual(c.x);
        expect(c.rect[1], key).toBeGreaterThanOrEqual(c.y);
        expect(c.rect[2], key).toBeLessThanOrEqual(c.x + 1);
        expect(c.rect[3], key).toBeLessThanOrEqual(c.y + 1);
        expect(c.z, key).toBeGreaterThan(0.2);
        expect(c.z, key).toBeLessThanOrEqual(def.h + 0.01);
      }
    }
  });

  it("손으로 그린 책상·낮은 책장은 그림의 윤곽 꼭대기 높이에 평평한 윗면이 있다", () => {
    expect(TOPS.desk.cells.map((c) => c.z)).toEqual([0.96, 0.96]);
    expect(TOPS.bookshelf_low.cells.map((c) => c.z)).toEqual([1.22, 1.22]);
    // 낮은 책장은 깊이가 0.62칸이라 윗면도 등 쪽(y = 0)부터 그만큼
    expect(TOPS.bookshelf_low.cells[0].rect).toEqual([0, 0, 1, 0.62]);
  });
});

const at = (id: string, key: string, x: number, y: number, turn = 0): Placed => ({ id, key, x, y, turn, wall: null });
const fits = (room: Placed[], key: string, x: number, y: number, turn = 0, ignore?: string) => fitsFloor(room, 7, itemDef(key)!, x, y, turn, ignore);

describe("가구 위에 소품 올리기", () => {
  // 책상 2×1 을 (2, 2) 에, 앞모습(돌림 0)
  const desk = at("desk", "desk", 2, 2);

  it("소품은 윗면 가구의 칸에 올라간다: 윗면 높이에, 칸 하나에 하나씩", () => {
    expect(fits([desk], "candles", 2, 2)).toBe(true);
    const a = at("a", "candles", 2, 2);
    const p = perchAt([desk], "candles", 2, 2, 0)!;
    expect(p.on).toBe("desk");
    expect(p.z).toBe(0.96);
    expect(p.at).toEqual([2.5, 2.5]);
    // 같은 칸에 둘은 안 되고, 옆 칸은 된다
    expect(fits([desk, a], "globe", 2, 2)).toBe(false);
    expect(fits([desk, a], "globe", 3, 2)).toBe(true);
    expect(baseOf([desk, a], a)?.id).toBe("desk");
  });

  it("가구가 아니거나 소품이 아니면 겹치지 않는다(소파 위, 책상 위의 의자)", () => {
    const sofa = at("sofa", "sofa_two", 2, 4);
    expect(fits([sofa], "candles", 2, 4)).toBe(false);
    expect(fits([desk], "chair_wood", 2, 2)).toBe(false);
    expect(fits([desk], "plant_cactus", 2, 2)).toBe(false);
  });

  it("꼭대기가 천장 높이를 넘는 소품은 키 큰 책장 위에 못 올린다", () => {
    const shelf = at("s", "shelf_book", 0, 0);
    expect(2.2 + itemDef("vase_pampas")!.h).toBeGreaterThan(CEILING);
    expect(fits([shelf], "vase_pampas", 0, 0)).toBe(false);
    expect(fits([shelf], "lantern", 0, 0)).toBe(true);
  });

  it("윗면이 좁으면 받침이 들어가는 소품만(낮은 책장 깊이 0.62칸), 받침은 윗면 가운데에", () => {
    const shelf = at("s", "bookshelf_low", 0, 0);
    expect(fits([shelf], "globe", 0, 0)).toBe(true);
    expect(fits([shelf], "record_player", 0, 0)).toBe(false);
    expect(perchAt([shelf], "globe", 0, 0, 0)!.at).toEqual([0.5, 0.31]);
  });

  it("윗면에 그려 둔 큰 것(TV)은 피하고, 작은 장식(컵)은 덮는다", () => {
    const tv = at("tv", "tv_stand", 0, 0);
    expect(fits([tv], "record_player", 0, 0)).toBe(false);
    const p = perchAt([tv], "lantern", 0, 0, 0)!;
    expect(p).not.toBeNull();
    // TV 앞(모형 y 0.47 보다 앞)으로 비켜 선다
    expect(p.cover[1]).toBeGreaterThanOrEqual(0.47);
    const side = at("t", "table_side", 4, 4);
    const lamp = perchAt([side], "lamp_mushroom", 4, 4, 0)!;
    expect(lamp.z).toBe(0.52);
    expect(lamp.cover.map((v) => Math.round(v * 100) / 100)).toEqual([0.17, 0.17, 0.83, 0.83]);
  });

  it("끼니를 차리는 작은 원탁은 접시 자리를 비워 둔다", () => {
    const round = at("r", "table_round", 0, 0);
    const p = perchAt([round], "lantern", 0, 0, 0);
    if (p) for (const r of TOPS.table_round.busy ?? []) expect(p.cover[0] < r[2] && r[0] < p.cover[2] && p.cover[1] < r[3] && r[1] < p.cover[3]).toBe(false);
  });

  it("가구를 옮기거나 돌리면 위의 소품이 같은 칸에 붙어 같이 돈다", () => {
    const a = at("a", "candles", 2, 2);
    const b = at("b", "globe", 3, 2, 1);
    const room = [desk, a, b];
    // 소품이 가구 자리를 막지 않는다: 오른쪽으로 한 칸(제 소품이 있던 칸으로)
    expect(fits(room, "desk", 3, 2, 0, "desk")).toBe(true);
    expect(carried(room, desk, { x: 3, y: 2, turn: 0 })).toEqual([
      { id: "a", x: 3, y: 2, turn: 0 },
      { id: "b", x: 4, y: 2, turn: 1 },
    ]);
    // 돌림 1(1×2): 모형 왼쪽 칸이 아래로 간다
    const moved = carried(room, desk, { x: 4, y: 4, turn: 1 });
    expect(moved).toEqual([
      { id: "a", x: 4, y: 5, turn: 1 },
      { id: "b", x: 4, y: 4, turn: 2 },
    ]);
    const after = room.map((p) => (p.id === "desk" ? { ...p, x: 4, y: 4, turn: 1 } : { ...p, ...moved.find((m) => m.id === p.id)! }));
    expect([...perches(after).values()].map((p) => p.on)).toEqual(["desk", "desk"]);
    // 바닥의 소품은 따라가지 않는다
    expect(carried([desk, at("c", "candles", 4, 2)], desk, { x: 0, y: 0, turn: 0 })).toEqual([]);
  });

  it("새 물건은 바닥 빈자리에만 둔다(가구 위에는 사람이 옮겨서)", () => {
    const room: Placed[] = [desk];
    // 바닥을 다 채우고 책상 윗면만 남긴다
    let n = 0;
    for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) if (!(y === 2 && (x === 2 || x === 3))) room.push(at(`f${n++}`, "cushion", x, y));
    expect(fits(room, "candles", 2, 2)).toBe(true);
    expect(findSpot(room, 7, itemDef("candles")!)).toBeNull();
  });

  it("가구 위의 소품은 걷는 칸을 막지 않고 앉는 자리도 없다, 누르면 가구 옆 칸까지 간다", () => {
    const book = at("bk", "book_stack", 3, 2);
    const world = buildWorld(7, [desk, book]);
    expect(world.owner(3, 2)).toBe("desk");
    expect(world.spots.some((s) => s.item === "bk")).toBe(false);
    const cells = approachCells(world, "bk").map((c) => `${c.at.x},${c.at.y}`);
    expect(cells.sort()).toEqual(["3.5,1.5", "3.5,3.5", "4.5,2.5"]);
    // 앞쪽 칸은 책상의 앞(+y)
    expect(approachCells(world, "bk").find((c) => c.front)?.at).toEqual({ x: 3.5, y: 3.5 });
  });
});
