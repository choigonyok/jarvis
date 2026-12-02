import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { itemDef, ITEMS } from "../shared/catalog";
import { buildArt, drawItem, drawItemSplit, drawWall } from "../src/room/art";
import { SPRITE_PX } from "../src/life/sprite";
import { drawnBounds, isDrawn } from "../src/room/drawn";
import { proj } from "../src/room/iso";
import type { DrawCtx } from "../src/room/kit";
import { depthOrder, View, type Bounds, type Turn } from "../src/room/model";

const ctx = (night: boolean): DrawCtx => ({
  id: "t",
  night,
  now: new Date(2026, 10, 23, night ? 22 : 14, 10),
  sky: "#CFE6EF",
  plant: { water: 90, stage: 4, maxStage: 4, ready: false, wilted: false, nextHours: null, thirsty: false },
  tank: { clarity: 100, fish: [{ id: "f", species: "fish_gold", name: "", hunger: 100, grown: 1, adult: true, sick: false }] },
});
const markup = (node: React.ReactNode) => renderToStaticMarkup(<svg>{node}</svg>);
const floors = ITEMS.filter((d) => d.kind !== "wall");
const walls = ITEMS.filter((d) => d.kind === "wall");

describe("물건 그림", () => {
  it("상점의 바닥 물건마다 그림이 있고, 낮·밤과 네 방향 모두 그려진다", () => {
    const missing = floors.filter((d) => !buildArt(d.key, ctx(false)) && !isDrawn(d.key)).map((d) => d.key);
    expect(missing).toEqual([]);
    for (const d of floors)
      for (const night of [false, true])
        for (const turn of [0, 1, 2, 3] as Turn[]) expect(markup(drawItem(d.key, ctx(night), turn)).length, `${d.key} ${turn}`).toBeGreaterThan(40);
  });

  it("벽 장식마다 그림이 있다", () => {
    const none = markup(drawWall("__none__", 0, ctx(false)));
    const missing = walls.filter((d) => markup(drawWall(d.key, 0, ctx(false))) === none).map((d) => d.key);
    expect(missing).toEqual([]);
    for (const d of walls) expect(markup(drawWall(d.key, 1, ctx(true))).length, d.key).toBeGreaterThan(40);
  });

  it("도형은 물건의 넓이 안에 있고, 높이는 목록의 높이 언저리다", () => {
    const out: string[] = [];
    for (const d of floors) {
      const art = buildArt(d.key, ctx(false));
      if (!art) continue;
      let top = 0;
      for (const p of art.prims) {
        const [x0, y0, z0, x1, y1, z1] = p.b;
        if (x0 < -0.05 || y0 < -0.05 || x1 > d.w + 0.05 || y1 > d.d + 0.05 || z0 < -0.01) out.push(`${d.key} 넓이 밖 ${p.b.map((n) => n.toFixed(2))}`);
        top = Math.max(top, z1);
      }
      if (top > d.h + 0.75) out.push(`${d.key} 높이 ${top.toFixed(2)} > ${d.h}`);
    }
    expect(out).toEqual([]);
  });
});

describe("돌려 그리기", () => {
  // 의자의 등받이 기둥(뒤)과 앉는 판(앞)
  const post: Bounds = [0.14, 0.1, 0, 0.22, 0.18, 1.02];
  const seat: Bounds = [0.1, 0.18, 0.42, 0.9, 0.92, 0.49];
  const order = (turn: Turn) => {
    const v = new View(turn, 1, 1);
    return depthOrder([post, seat].map((b) => v.bounds(b)));
  };

  it("앞을 보면 등받이가 먼저, 뒤를 보면 앉는 판이 먼저(등받이가 앞에 온다)", () => {
    expect(order(0)).toEqual([0, 1]);
    expect(order(2)).toEqual([1, 0]);
  });

  it("90도·270도 돌리면 넓이의 가로·세로가 바뀌고 모서리는 넓이 안에 머문다", () => {
    const v1 = new View(1, 2, 1);
    expect(v1.bounds([0, 0, 0, 2, 1, 1])).toEqual([0, 0, 0, 1, 2, 1]);
    const v3 = new View(3, 2, 1);
    expect(v3.bounds([0, 0, 0, 2, 1, 1])).toEqual([0, 0, 0, 1, 2, 1]);
    expect(new View(2, 2, 1).bounds([0, 0, 0, 0.5, 0.2, 1])).toEqual([1.5, 0.8, 0, 2, 1, 1]);
  });

  it("앞면 무늬는 그 면이 화면 쪽을 볼 때만", () => {
    const front = (t: Turn) => new View(t, 1, 1).sees(0, 1);
    expect([0, 1, 2, 3].map((t) => front(t as Turn))).toEqual([true, true, false, false]);
    const side = (t: Turn) => new View(t, 1, 1).sees(1, 0);
    expect([0, 1, 2, 3].map((t) => side(t as Turn))).toEqual([true, false, false, true]);
  });
});

describe("손그림풍(?style=doodle)", () => {
  it("손그림풍이 있는 물건은 네 방향 모두 그려지고 넓이 안에 있다", async () => {
    const { BUILDS, WALLS } = await import("../src/room/items/doodle");
    const { setArtStyle } = await import("../src/room/style");
    setArtStyle("doodle");
    try {
      const out: string[] = [];
      for (const key of Object.keys(BUILDS)) {
        const d = ITEMS.find((i) => i.key === key)!;
        const art = buildArt(key, ctx(false))!;
        for (const p of art.prims) {
          const [x0, y0, z0, x1, y1] = p.b;
          if (x0 < -0.05 || y0 < -0.05 || x1 > d.w + 0.05 || y1 > d.d + 0.05 || z0 < -0.01) out.push(`${key} ${p.b.map((n) => n.toFixed(2))}`);
        }
        for (const turn of [0, 1, 2, 3] as Turn[]) expect(markup(drawItem(key, ctx(false), turn)), `${key} ${turn}`).toContain("#2C2522");
      }
      expect(out).toEqual([]);
      for (const key of Object.keys(WALLS)) expect(markup(drawWall(key, 1, ctx(false)))).toContain("#2C2522");
    } finally {
      setArtStyle("classic");
    }
  });

});

describe("손으로 그린 가구(src/room/drawn.tsx)", () => {
  const files = (svg: string, key = "bed_wood") => [...svg.matchAll(new RegExp(`href="/furniture/${key}/([a-z-]+)\\.webp\\?v=[^"]*"`, "g"))].map((m) => m[1]);
  /** 누운 사람의 모형 상자: 모형 x 가 그 자리의 쪽(src/life/spots.ts 의 occupantBounds 와 같은 모양) */
  const lying = (x: number): Bounds => [x - 0.3, 0.45, 0.53, x + 0.3, 2.15, 0.83];

  it("앞모습은 돌림 0·1, 뒷모습은 돌림 2·3 에 쓰고, 돌림 0·2 는 좌우로 뒤집는다", () => {
    for (const turn of [0, 1, 2, 3] as Turn[]) {
      const svg = markup(drawItem("bed_wood", ctx(false), turn));
      expect(files(svg), `${turn}`).toEqual(turn < 2 ? ["front-under"] : ["back-under", "back-top"]);
      expect(svg.includes("scale(-"), `${turn}`).toBe(turn === 0 || turn === 2);
      // 그림 상자는 누르지 않고 윤곽만 누른다
      expect(svg).toContain('pointer-events="none"');
      expect(svg).toMatch(/<polygon points="[^"]+" fill="transparent"/);
    }
  });

  it("책장은 앞모습이 돌림 0(등이 오른쪽 위 벽)이라 돌림 1·3 을 좌우로 뒤집는다", () => {
    for (const turn of [0, 1, 2, 3] as Turn[]) {
      const svg = markup(drawItem("bookshelf_low", ctx(false), turn));
      expect(files(svg, "bookshelf_low"), `${turn}`).toEqual([turn < 2 ? "front-under" : "back-under"]);
      expect(svg.includes("scale(-"), `${turn}`).toBe(turn % 2 === 1);
    }
  });

  it("그린 가구는 넓이 안에 있고, 키는 목록의 높이 언저리다", () => {
    for (const key of ["bed_wood", "bookshelf_low", "chair_wood", "desk"]) {
      expect(isDrawn(key), key).toBe(true);
      const def = itemDef(key)!;
      for (const turn of [0, 1, 2, 3] as Turn[]) {
        const odd = turn % 2 === 1;
        const [w, d] = odd ? [def.d, def.w] : [def.w, def.d];
        const [x, y, bw, bh] = drawnBounds(key, turn)!;
        const at = `${key} ${turn}`;
        // 그림 상자에는 바닥 마름모(불투명한 화소로 잰다) 밖의 옅은 가장자리와 보이지 않는 화소(원목 침대 뒷모습 다리 밑
        // 17px 의 알파 1)가 그림 20px 남짓 들어 있다
        const slack = 24 * SPRITE_PX;
        expect(x, at).toBeGreaterThanOrEqual(proj(0, d)[0] - slack);
        expect(x + bw, at).toBeLessThanOrEqual(proj(w, 0)[0] + slack);
        expect(y + bh, at).toBeLessThanOrEqual(proj(w, d)[1] + slack);
        expect(-y / 28, at).toBeLessThan(def.h + 0.3);
      }
    }
  });

  it("의자에 앉으면 앞모습은 의자 → 사람, 뒷모습은 의자 → 사람 → 등받이 차례로 그린다", () => {
    const sitting: Bounds = [0.25, 0.3, 0.49, 0.75, 0.8, 1.4];
    for (const turn of [0, 1, 2, 3] as Turn[]) {
      const split = drawItemSplit("chair_wood", ctx(false), turn, [{ b: sitting }]);
      expect(split.order, `${turn}`).toEqual([0]);
      expect(
        split.parts.map((p) => files(markup(p), "chair_wood")),
        `${turn}`,
      ).toEqual(turn < 2 ? [["front-under"], []] : [["back-under"], ["back-top"]]);
    }
  });

  it("누우면 빈 침대 → 먼 사람 → 그 이불 → 가까운 사람 → 그 이불 → 앞 조각 차례로 끼워 그린다", () => {
    const parts = (turn: Turn, xs: number[]) => {
      const split = drawItemSplit("bed_wood", ctx(false), turn, xs.map((x) => ({ b: lying(x) })));
      return { order: split.order, files: split.parts.map((p) => files(markup(p))) };
    };
    // 돌림 1(앞모습 그대로): 모형 왼쪽(x < 1) 자리가 가까운 쪽(그림의 l)
    expect(parts(1, [0.59, 1.41])).toEqual({ order: [1, 0], files: [["front-under"], ["front-r"], ["front-l"]] });
    // 돌림 0(뒤집음): 모형 오른쪽이 가까운 쪽
    expect(parts(0, [0.59, 1.41])).toEqual({ order: [0, 1], files: [["front-under"], ["front-r"], ["front-l"]] });
    // 돌림 3(뒷모습): 머리판 앞 조각은 맨 나중
    expect(parts(3, [0.59, 1.41])).toEqual({ order: [0, 1], files: [["back-under"], ["back-r", "back-under-l"], ["back-l", "back-top"]] });
    // 한 사람만 누우면 그 사람 몫 이불(과 그 사람이 들춰 드러나는 시트)만, 빈 자리는 빈 침대의 반듯한 이불 그대로
    expect(parts(1, [1.41])).toEqual({ order: [0], files: [["front-under"], ["front-r"]] });
    expect(parts(2, [0.59])).toEqual({ order: [0], files: [["back-under", "back-under-l"], ["back-l", "back-top"]] });
    expect(parts(3, [1.41])).toEqual({ order: [0], files: [["back-under", "back-under-l"], ["back-l", "back-top"]] });
    expect(parts(3, [0.59])).toEqual({ order: [0], files: [["back-under"], ["back-r", "back-top"]] });
  });
});
