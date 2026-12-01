import { describe, expect, it } from "vitest";
import { actorBox, bodyBox, planGhosts, screenBox, screenHull, touches, type Layer } from "../src/room/ghosts";

const item = (id: string, x: number, y: number, h = 1.5, sitters?: string[]): Layer => ({ ids: [`art-${id}`], box: screenBox(x, y, 1, 1, h, 6), hull: screenHull(x, y, 1, 1, h), ...(sitters ? { sitters } : {}) });
const person = (id: string): Layer => ({ ids: [], box: [0, 0, 0, 0], hull: [], actor: id });

describe("물건 뒤의 실루엣", () => {
  const at: Record<string, [number, number]> = { a: [2.5, 2.5], b: [5.5, 1.5] };
  const boxOf = (id: string) => (at[id] ? actorBox(...at[id]) : null);
  const plain = (plan: ReturnType<typeof planGhosts>) => plan.map((list) => list.map(({ id, occ }) => ({ id, occ })));

  it("사람보다 나중에 그리는(앞에 선) 물건이 화면에서 겹치면 그 물건이 가린다", () => {
    const plan = planGhosts([item("shelf-back", 1, 1), person("a"), item("wardrobe", 3, 3)], boxOf);
    expect(plain(plan)).toEqual([[], [], [{ id: "a", occ: ["art-wardrobe"] }]]);
  });

  it("화면 윤곽은 상자의 볼록 육각형", () => {
    const hull = screenHull(0, 0, 1, 1, 1);
    expect(hull).toHaveLength(6);
    expect(touches([-1, 10, 1, 12], hull)).toBe(true);
    expect(touches([25, -27, 27, -25], hull)).toBe(false);
  });

  it("먼저 그린(뒤에 있는) 물건, 멀리 떨어진 물건, 다른 사람은 가리지 않는다", () => {
    const plan = planGhosts([item("behind", 2, 1), person("a"), person("b"), item("far", 6, 6)], boxOf);
    expect(plan.flat()).toEqual([]);
  });

  it("앉은 사람은 앉은 물건을 빼고 그 뒤에 그리는 물건만", () => {
    const plan = planGhosts([item("sofa", 2, 2, 0.9, ["a"]), item("table", 3, 3, 0.5)], boxOf);
    expect(plain(plan)).toEqual([[], [{ id: "a", occ: ["art-table"] }]]);
  });

  it("실루엣은 가린 물건마다 그 물건 바로 다음에 그린다(그보다 앞에 선 것이 덮게)", () => {
    const plan = planGhosts([person("a"), item("chair", 2, 3, 0.9), person("b"), item("wardrobe", 3, 3)], boxOf);
    expect(plain(plan)).toEqual([[], [{ id: "a", occ: ["art-chair"] }], [], [{ id: "a", occ: ["art-wardrobe"] }]]);
  });

  it("앉은 사람 사이로 나뉜 물건은 조각마다 가린다", () => {
    const split: Layer = { ids: ["art-bed-0", "art-bed-1"], box: screenBox(3, 3, 2, 2, 1, 6), hull: screenHull(3, 3, 2, 2, 1), sitters: ["b"] };
    expect(plain(planGhosts([person("a"), split], boxOf))).toEqual([[], [{ id: "a", occ: ["art-bed-0", "art-bed-1"] }]]);
  });

  it("실루엣은 지금 몸이 가린 물건의 윤곽과 겹칠 때만(누우면 몸이 눕는 만큼)", () => {
    const fridge = screenHull(4, 4, 2, 1, 1.9);
    expect(touches(bodyBox({ x: 4.5, y: 3.5, z: 0, pose: "stand" }), fridge)).toBe(true);
    expect(touches(bodyBox({ x: 6.5, y: 0.5, z: 0, pose: "walk" }), fridge)).toBe(false);
    // 낮은 조리대의 네모 범위 빈 모서리(뒤 오른쪽 위)에 발만 닿는 자리는 겹치지 않는다
    const counter = screenHull(5, 6, 2, 1, 0.95);
    expect(touches(bodyBox({ x: 4.5, y: 3.5, z: 0, pose: "stand" }), counter)).toBe(false);
    const lying = bodyBox({ x: 2, y: 2, z: 0.5, pose: "sleep" });
    const standing = bodyBox({ x: 2, y: 2, z: 0.5, pose: "stand" });
    expect(lying[2] - lying[0]).toBeGreaterThan(standing[2] - standing[0]);
    expect(lying[3] - lying[1]).toBeLessThan(standing[3] - standing[1]);
  });
});
