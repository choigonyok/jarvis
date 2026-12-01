import { describe, expect, it } from "vitest";
import { darkenOutlines } from "../scripts/outline.mjs";

/** w×h RGBA 그림: paint 가 색을 주면 불투명, null 이면 투명 */
function img(w, h, paint) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = paint(x, y);
      if (c) d.set([...c, 255], (y * w + x) * 4);
    }
  return d;
}
const W = 60;
const H = 30;
const RED = [238, 50, 50];
const RED_LINE = [217, 42, 42];
const YELLOW = [255, 214, 35];
/** 왼쪽은 3px 테두리를 두른 빨강 네모(사용자 그림처럼 같은 색 계열의 조금 어두운 테두리), 오른쪽은 테두리 없는 노랑 네모 */
const picture = (mid) =>
  img(W, H, (x, y) => {
    if (x < 28) {
      // 섞인 화소는 실제 그림처럼 드문드문(주된 색이 되지 않게) 한 화소만
      if (mid && x === 3 && y === 15) return mid;
      return x < 3 || x >= 25 || y < 3 || y >= 27 ? RED_LINE : RED;
    }
    return x >= 32 ? YELLOW : null;
  });
const at = (d, x, y) => Array.from(d.slice((y * W + x) * 4, (y * W + x) * 4 + 3));

describe("사용자가 칠한 테두리 어둡게(scripts/outline.mjs)", () => {
  it("같은 색 계열의 더 밝은 색 곁에 붙은 더 어두운 색만 테두리로 보고 0.8배, 칠한 곳과 다른 색은 그대로", () => {
    const d = picture(null);
    const main = darkenOutlines(d, W, H, 0.2);
    expect(main.filter((m) => m.outline).map((m) => m.c)).toEqual([RED_LINE]);
    expect(at(d, 1, 15)).toEqual([174, 34, 34]);
    expect(at(d, 14, 15)).toEqual(RED);
    expect(at(d, 45, 15)).toEqual(YELLOW);
  });

  it("테두리와 칠한 색이 섞인 가장자리 화소는 테두리 색이 섞인 만큼만 어둡게", () => {
    // 빨강과 테두리의 한가운데 색
    const d = picture([228, 46, 46]);
    darkenOutlines(d, W, H, 0.2);
    const [r, g, b] = at(d, 3, 15);
    expect(Math.abs(r - 206)).toBeLessThanOrEqual(1);
    expect(Math.abs(g - 42)).toBeLessThanOrEqual(1);
    expect(Math.abs(b - 42)).toBeLessThanOrEqual(1);
  });

  it("테두리가 없는 그림은 그대로", () => {
    const d = img(W, H, (x) => (x < 30 ? RED : YELLOW));
    const before = Array.from(d);
    darkenOutlines(d, W, H, 0.2);
    expect(Array.from(d)).toEqual(before);
  });
});
