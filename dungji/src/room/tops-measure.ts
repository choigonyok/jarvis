// 가구 윗면과 소품 받침을 그림에서 잰다. shared/tops-data.ts 는 이 값을 적어 둔 것이고, tests/tops.test.ts 가 둘이 같은지 본다
// (그림을 고치면 `UPDATE_TOPS=1 npx vitest run tests/tops.test.ts` 로 다시 적는다).
//
// 코드로 그린 가구는 그림이 모형 상자([x0, y0, z0, x1, y1, z1], src/room/model.tsx 의 Art)를 쌓은 것이라, 칸 안의 점마다 가장 높은
// 면을 구하면 높이 지도가 된다. 칸에서 가장 넓게 덮인 높이가 그 칸의 윗면이다. 윗면에 놓인 도형들은 서로 닿는 것끼리 묶어, 낮고
// 작은 묶음(컵·귤·리모컨)은 소품이 덮으면 치우는 장식으로, 높거나 큰 묶음(TV·모니터·거울·화분)은 소품을 둘 수 없는 자리로 적는다.
// 손으로 그린 가구는 상자가 없어서, 바닥 마름모의 위 꼭짓점(origin)과 누르는 윤곽의 꼭대기 차이가 윗면 높이다
// (윗면이 평평한 책상·낮은 책장만 올린다).

import { itemDef } from "../../shared/catalog";
import { MEAL_TABLES } from "../../shared/essentials";
import { PROP_KEYS, SURFACE_KEYS, type Rect, type Top, type TopCell } from "../../shared/tops";
import { ART_HALF_TILE } from "../life/sprite";
import { buildArt } from "./art";
import { drawnArtOf } from "./drawn";
import type { DrawCtx } from "./kit";
import type { Bounds } from "./model";

const CTX: DrawCtx = { id: "measure", night: false, now: new Date("2026-06-01T12:00:00+09:00"), sky: "#BFE0EE" };
/** 칸 하나를 M×M 점으로 잰다 */
const M = 24;
/** 이보다 낮고 작은 장식 묶음은 소품이 덮으면 치운다 */
const LOOSE_H = 0.45;
const LOOSE_W = 0.45;
const round = (n: number) => Math.round(n * 100) / 100;
const roundRect = (r: Rect): Rect => [round(r[0]), round(r[1]), round(r[2]), round(r[3])];

/** 끈 모습과 켠 모습의 도형들, 끼니를 차리는 식탁이면 접시를 차린 모습에만 있는 도형(밥그릇·도시락) */
function shapes(key: string): { off: Bounds[]; on: Bounds[]; meal: Bounds[] } {
  const [off, on] = [false, true].map((lit) => buildArt(key, { ...CTX, on: lit })?.prims.map((p) => p.b) ?? []);
  const seen = new Set(off.map((b) => b.join()));
  const meal = MEAL_TABLES.includes(key)
    ? [{ meal: 3 }, { meal: 3, box: 3 }].flatMap((m) => buildArt(key, { ...CTX, ...m })?.prims.map((p) => p.b) ?? []).filter((b) => !seen.has(b.join()))
    : [];
  return { off, on, meal };
}

const overlaps = (a: Rect, b: Rect, pad = 0) => a[0] < b[2] + pad && b[0] < a[2] + pad && a[1] < b[3] + pad && b[1] < a[3] + pad;
const flat = (b: Bounds): Rect => [b[0], b[1], b[3], b[4]];
const union = (a: Rect, b: Rect): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** 서로 닿는(0.02 안) 도형끼리 묶는다: 묶음마다 바닥 사각형과 가장 높은 곳 */
function clusters(list: Bounds[]): { r: Rect; top: number }[] {
  const out = list.map((b) => ({ r: flat(b), top: b[5] }));
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < out.length && !changed; i++)
      for (let j = i + 1; j < out.length && !changed; j++)
        if (overlaps(out[i].r, out[j].r, 0.02)) {
          out[i] = { r: union(out[i].r, out[j].r), top: Math.max(out[i].top, out[j].top) };
          out.splice(j, 1);
          changed = true;
        }
  }
  return out;
}

/** 코드로 그린 가구의 윗면 */
function codeTop(key: string): Top {
  const def = itemDef(key)!;
  const { off, on, meal } = shapes(key);
  // 넓이가 있는 도형만 높이 지도에 든다(면 위 무늬·선·작은 점은 올려 둘 판이 아니다). 바닥의 그림자는 뺀다.
  const solid = off.filter((b) => b[3] - b[0] > 0.01 && b[4] - b[1] > 0.01 && b[5] > 0.02);
  const cells: TopCell[] = [];
  for (let cx = 0; cx < def.w; cx++)
    for (let cy = 0; cy < def.d; cy++) {
      const count = new Map<number, number>();
      for (let i = 0; i < M; i++)
        for (let j = 0; j < M; j++) {
          const [x, y] = [cx + (i + 0.5) / M, cy + (j + 0.5) / M];
          let z = 0;
          for (const b of solid) if (x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4]) z = Math.max(z, b[5]);
          z = round(z);
          if (z > 0.02) count.set(z, (count.get(z) ?? 0) + 1);
        }
      let z = 0;
      let best = 0;
      for (const [h, c] of count) if (c > best || (c === best && h > z)) [z, best] = [h, c];
      // 칸 넓이의 4할도 안 되면 판이 아니다(기둥·등받이·둥근 지붕)
      if (!z || best < M * M * 0.4) continue;
      // 윗면 사각형: 그 높이에 윗면이 닿는 도형들의 바닥 사각형(칸 안으로 자른 것)
      let rect: Rect | null = null;
      for (const b of solid) {
        if (Math.abs(b[5] - z) > 0.02) continue;
        const r: Rect = [Math.max(b[0], cx), Math.max(b[1], cy), Math.min(b[3], cx + 1), Math.min(b[4], cy + 1)];
        if (r[2] - r[0] > 0.01 && r[3] - r[1] > 0.01) rect = rect ? union(rect, r) : r;
      }
      if (rect && rect[2] - rect[0] >= 0.3 && rect[3] - rect[1] >= 0.3) cells.push({ x: cx, y: cy, z, rect: roundRect(rect) });
    }
  // 윗면 위에 그려 둔 것: 윗면보다 솟은 도형 가운데 윗면 사각형에 닿는 것(끈 모습과 켠 모습 모두)
  const busy: Rect[] = [];
  const loose: Rect[] = [];
  const above = (b: Bounds) => cells.find((c) => b[5] > c.z + 0.03 && overlaps(flat(b), c.rect, 0.02));
  for (const g of clusters([...off, ...on].filter((b) => above(b)))) {
    const cell = cells.find((c) => overlaps(g.r, c.rect, 0.02))!;
    const pad: Rect = [g.r[0] - 0.02, g.r[1] - 0.02, g.r[2] + 0.02, g.r[3] + 0.02];
    const small = g.top - cell.z <= LOOSE_H && g.r[2] - g.r[0] <= LOOSE_W && g.r[3] - g.r[1] <= LOOSE_W;
    (small ? loose : busy).push(roundRect(pad));
  }
  // 끼니 때 차리는 접시 자리는 늘 비워 둔다(소품이 덮어 치우면 안 된다)
  for (const g of clusters(meal.filter((b) => above(b)))) busy.push(roundRect([g.r[0] - 0.02, g.r[1] - 0.02, g.r[2] + 0.02, g.r[3] + 0.02]));
  return { cells, ...(busy.length ? { busy } : {}), ...(loose.length ? { loose } : {}) };
}

/** 손으로 그린 가구: 윤곽 꼭대기 높이의 평평한 윗면이 그린 바닥(art.size, 가운데 또는 등 쪽)을 덮는다 */
function drawnTop(key: string): Top {
  const def = itemDef(key)!;
  const art = drawnArtOf(key)!;
  const top = Math.min(...art.front.outline.map((p) => p[1]));
  const z = round((art.front.origin[1] - top) / ART_HALF_TILE);
  const [aw, ad] = art.size;
  const ox = (def.w - aw) / 2;
  const oy = art.center ? (def.d - ad) / 2 : 0;
  const cells: TopCell[] = [];
  for (let cx = 0; cx < def.w; cx++)
    for (let cy = 0; cy < def.d; cy++) {
      const r: Rect = [Math.max(ox, cx), Math.max(oy, cy), Math.min(ox + aw, cx + 1), Math.min(oy + ad, cy + 1)];
      if (r[2] - r[0] >= 0.3 && r[3] - r[1] >= 0.3) cells.push({ x: cx, y: cy, z, rect: roundRect(r) });
    }
  return { cells };
}

/** 가구 하나의 윗면(돌리지 않은 모형 좌표) */
export function measureTop(key: string): Top {
  return drawnArtOf(key) ? drawnTop(key) : codeTop(key);
}

/** 소품의 받침: 바닥(z 0.05 아래)에서 시작하는 도형들의 바닥 사각형(그림자는 빼고, 1×1 칸 안) */
export function measureBase(key: string): Rect {
  const all = shapes(key).off.filter((b) => b[5] > 0.02);
  const feet = all.filter((b) => b[2] <= 0.05);
  const list = feet.length ? feet : all;
  const r = list.map(flat).reduce(union);
  return roundRect([Math.max(0, r[0]), Math.max(0, r[1]), Math.min(1, r[2]), Math.min(1, r[3])]);
}

/** shared/tops-data.ts 에 적을 값 전부 */
export function measureAll(): { tops: Record<string, Top>; bases: Record<string, Rect> } {
  const tops: Record<string, Top> = {};
  for (const key of SURFACE_KEYS) tops[key] = measureTop(key);
  const bases: Record<string, Rect> = {};
  for (const key of PROP_KEYS) bases[key] = measureBase(key);
  return { tops, bases };
}

/** shared/tops-data.ts 의 내용 */
export function topsSource(m: ReturnType<typeof measureAll>): string {
  const rects = (list: Rect[]) => `[${list.map((r) => `[${r.join(", ")}]`).join(", ")}]`;
  const top = (t: Top) =>
    `{ cells: [${t.cells.map((c) => `{ x: ${c.x}, y: ${c.y}, z: ${c.z}, rect: [${c.rect.join(", ")}] }`).join(", ")}]` +
    (t.busy ? `, busy: ${rects(t.busy)}` : "") +
    (t.loose ? `, loose: ${rects(t.loose)}` : "") +
    " }";
  return [
    "// 자동으로 만든 파일이다(src/room/tops-measure.ts). 손으로 고치지 않는다: 그림을 고친 뒤 `UPDATE_TOPS=1 npx vitest run tests/tops.test.ts`.",
    'import type { Rect, Top } from "./tops";',
    "",
    "/** 가구마다 윗면(돌리지 않은 모형 좌표) */",
    "export const TOPS: Record<string, Top> = {",
    ...Object.entries(m.tops).map(([k, t]) => `  ${k}: ${top(t)},`),
    "};",
    "",
    "/** 소품마다 받침(1×1 칸 안, 돌리지 않은 모형 좌표) */",
    "export const BASES: Record<string, Rect> = {",
    ...Object.entries(m.bases).map(([k, r]) => `  ${k}: [${r.join(", ")}],`),
    "};",
    "",
  ].join("\n");
}
