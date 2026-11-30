import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COLORS, DEFAULT_OUTFITS, lookProblem, OUTFIT_FILLS, wearDef, type Look } from "../shared/look";
import type { CharView, Pose } from "../src/life/char";
import { SpriteCharacter } from "../src/life/sprite";

type Pt = [number, number];
type CharMeta = {
  se: { w: number; h: number; anchor: Pt; walk: { img: string; ms: number; head: number; eyes: number }[] };
  ne: { w: number; h: number; anchor: Pt };
  lie: Record<"face" | "back", { w: number; h: number; head: Pt; anchor: Pt }>;
  ears: { se: { w: number; h: number; anchor: Pt } };
};
type HatMeta = Record<"se" | "ne" | "lie-face" | "lie-back", { w: number; h: number; anchor: Pt }>;
type CapeMeta = Record<"se" | "ne", { w: number; h: number; anchor: Pt }>;

const CHARS = ["bear", "rabbit", "cat"] as const;
const metaOf = (c: string) => JSON.parse(readFileSync(`public/chars/${c}/meta.json`, "utf8")) as CharMeta;
const santa = JSON.parse(readFileSync("public/hats/santa/meta.json", "utf8")) as HatMeta;
const cape = JSON.parse(readFileSync("public/capes/santa/meta.json", "utf8")) as CapeMeta;

const look = (c: string, hat: string | null = "hat_santa", capeKey: string | null = null): Look => ({ char: `char_${c}`, hood: "hood_bear", color: "color_palesky", hat, cape: capeKey, glasses: null, outfits: { ...DEFAULT_OUTFITS, night: null } });
const view = (c: string, pose: Pose, face: number, hat: string | null = "hat_santa", capeKey: string | null = null): CharView => ({ x: 1, y: 1, z: pose === "sleep" ? 0.5 : 0, face, pose, t: 0, look: look(c, hat, capeKey) });
const markup = (v: CharView) => renderToStaticMarkup(<svg>{SpriteCharacter({ v })}</svg>);
/** 그림(image) 하나의 속성: href 가 path 를 품은 것 */
function image(svg: string, path: string) {
  const tag = svg.match(new RegExp(`<image[^>]*href="[^"]*${path}[^"]*"[^>]*>`))?.[0];
  if (!tag) return null;
  const num = (k: string) => Number(tag.match(new RegExp(` ${k}="([-0-9.]+)"`))?.[1] ?? 0);
  return { x: num("x"), y: num("y"), w: num("width"), h: num("height") };
}

describe("손으로 그린 사람: 누운 그림과 모자", () => {
  it("방향마다 쓰는 그림 파일이 옷장의 모든 색으로 있다", () => {
    for (const c of CHARS)
      for (const color of Object.keys(COLORS))
        for (const side of ["lie-face", "lie-back", "se", "ne"]) expect(existsSync(`public/chars/${c}/${side}-${color}.png`), `${c} ${side} ${color}`).toBe(true);
    for (const k of ["se", "ne", "lie-face", "lie-back"]) expect(existsSync(`public/hats/santa/${k}.png`), k).toBe(true);
    for (const k of ["se", "ne"]) expect(existsSync(`public/capes/santa/${k}.png`), k).toBe(true);
    for (const c of CHARS) for (const color of Object.keys(COLORS)) expect(existsSync(`public/chars/${c}/ears-se-${color}.png`), `${c} ears ${color}`).toBe(true);
  });

  it("산타 모자를 쓰면 앞모습에서 가까운 귀를 기준점에 맞춰 모자 위에 얹는다(뒷모습·잘 때·모자 없을 때는 없다)", () => {
    for (const c of CHARS) {
      const m = metaOf(c);
      for (const face of [0, Math.PI / 2]) {
        const svg = markup(view(c, "stand", face));
        const ears = image(svg, `/chars/${c}/ears-se-color_palesky.png`);
        expect(ears, `${c} ${face}`).toEqual({ x: m.se.anchor[0] - m.ears.se.anchor[0], y: m.se.anchor[1] - m.ears.se.anchor[1], w: m.ears.se.w, h: m.ears.se.h });
        expect(svg.indexOf("/hats/santa/se.png")).toBeLessThan(svg.indexOf("/ears-se-"));
      }
      for (const face of [-Math.PI / 2, Math.PI]) expect(markup(view(c, "stand", face))).not.toContain("/ears-se-");
      for (const face of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) expect(markup(view(c, "sleep", face))).not.toContain("/ears-se-");
      expect(markup(view(c, "stand", 0, null))).not.toContain("/ears-se-");
      expect(markup(view(c, "stand", 0, "hat_beret"))).not.toContain("/ears-se-");
      expect(markup(view(c, "stand", 0, null, "cape_santa"))).not.toContain("/ears-se-");
    }
  });

  it("걸으면 어느 방향이든 서 있는 그림 그대로 통통 튄다(뜨는 높이가 박자마다 바뀐다)", () => {
    const placeOf = (svg: string) => svg.match(/<g transform="translate\(([-0-9.]+) ([-0-9.]+)\)/)?.slice(1).map(Number);
    for (const c of CHARS)
      for (const [dir, face] of [
        ["se", 0],
        ["ne", -Math.PI / 2],
      ] as const) {
        const down = markup({ ...view(c, "walk", face), t: 0 });
        const up = markup({ ...view(c, "walk", face), t: 130 });
        expect(down, `${c} ${dir}`).toContain(`/chars/${c}/${dir}-color_palesky.png`);
        expect(up, `${c} ${dir}`).toContain(`/chars/${c}/${dir}-color_palesky.png`);
        expect(up).not.toMatch(/walk[12]-/);
        expect(placeOf(up)![1], `${c} ${dir}`).toBeLessThan(placeOf(down)![1]);
      }
  });

  it("서 있으면 모자 그림의 기준점을 캐릭터 그림의 기준점에 겹친다(meta.json 과 같은 값)", () => {
    for (const c of CHARS) {
      const m = metaOf(c);
      for (const [dir, face] of [
        ["se", 0],
        ["ne", -Math.PI / 2],
      ] as const) {
        const svg = markup(view(c, "stand", face));
        const body = image(svg, `/chars/${c}/${dir}-color_palesky.png`);
        expect(body, `${c} ${dir}`).toEqual({ x: 0, y: 0, w: m[dir].w, h: m[dir].h });
        const hat = image(svg, `/hats/santa/${dir}.png`);
        expect(hat, `${c} ${dir}`).toEqual({ x: m[dir].anchor[0] - santa[dir].anchor[0], y: m[dir].anchor[1] - santa[dir].anchor[1], w: santa[dir].w, h: santa[dir].h });
      }
    }
  });

  it("자면 누운 그림: 발 쪽이 왼쪽 아래면 얼굴, 오른쪽 아래면 뒤집은 얼굴, 오른쪽 위면 뒤통수, 왼쪽 위면 뒤집은 뒤통수", () => {
    const cases: [number, "face" | "back", boolean][] = [
      [Math.PI / 2, "face", false],
      [0, "face", true],
      [-Math.PI / 2, "back", false],
      [Math.PI, "back", true],
    ];
    for (const c of CHARS) {
      const m = metaOf(c);
      for (const [face, side, flipped] of cases) {
        const svg = markup(view(c, "sleep", face));
        const body = image(svg, `/chars/${c}/lie-${side}-color_palesky.png`);
        expect(body, `${c} ${side}`).toEqual({ x: 0, y: 0, w: m.lie[side].w, h: m.lie[side].h });
        expect(svg.includes("scale(-"), `${c} ${face}`).toBe(flipped);
        // 머리 가운데가 원점에 오게 옮긴다
        expect(svg).toContain(`translate(${-m.lie[side].head[0]} ${-m.lie[side].head[1]})`);
        const hat = image(svg, `/hats/santa/lie-${side}.png`);
        const hm = santa[`lie-${side}`];
        expect(hat, `${c} ${side}`).toEqual({ x: m.lie[side].anchor[0] - hm.anchor[0], y: m.lie[side].anchor[1] - hm.anchor[1], w: hm.w, h: hm.h });
        // 서 있는 그림(머리만 자르던 그림)은 쓰지 않는다
        expect(svg).not.toMatch(/\/(se|ne)-color_/);
      }
    }
  });

  it("그림이 없는 모자와 모자를 안 쓴 사람에게는 모자 그림이 없다", () => {
    for (const hat of ["hat_beret", null])
      for (const pose of ["stand", "sleep"] as Pose[]) expect(markup(view("bear", pose, 0, hat))).not.toContain("/hats/");
  });

  it("망토는 기준점에 맞춰 몸·눈 위, 모자 아래에 얹고, 누운 그림이 없어 잘 때는 안 보인다", () => {
    for (const c of CHARS) {
      const m = metaOf(c);
      for (const [dir, face] of [
        ["se", 0],
        ["ne", -Math.PI / 2],
      ] as const) {
        const svg = markup(view(c, "stand", face, "hat_santa", "cape_santa"));
        expect(image(svg, `/capes/santa/${dir}.png`), `${c} ${dir}`).toEqual({ x: m[dir].anchor[0] - cape[dir].anchor[0], y: m[dir].anchor[1] - cape[dir].anchor[1], w: cape[dir].w, h: cape[dir].h });
        const at = (path: string) => svg.indexOf(path);
        expect(at(`/chars/${c}/${dir}-color_palesky.png`)).toBeLessThan(at("/capes/santa/"));
        expect(at("/capes/santa/")).toBeLessThan(at("/hats/santa/"));
        if (dir === "se") expect(at(`/chars/${c}/se-eyes-`)).toBeLessThan(at("/capes/santa/"));
      }
      for (const face of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) expect(markup(view(c, "sleep", face, null, "cape_santa"))).not.toContain("/capes/");
    }
  });

  it("산타 망토는 망토 칸의 옷이라 사야 두른다", () => {
    expect(wearDef("cape_santa")?.slot).toBe("cape");
    expect(wearDef("cape_santa")?.free).toBeFalsy();
    const base = { hood: "hood_bear", color: "color_cream", hat: null, glasses: null };
    expect(lookProblem({ ...base, cape: "cape_santa" }, new Set())).toBe("그 망토는 아직 없어요.");
    expect(lookProblem({ ...base, cape: "hat_santa" }, new Set(["hat_santa"]))).toBe("그 망토는 아직 없어요.");
    expect(lookProblem({ ...base, cape: "cape_santa" }, new Set(["cape_santa"]))).toBeNull();
  });

  it("산타 모자는 모자 칸의 옷이라 사야 쓴다", () => {
    expect(wearDef("hat_santa")?.slot).toBe("hat");
    expect(wearDef("hat_santa")?.free).toBeFalsy();
    const base = { hood: "hood_bear", color: "color_cream", glasses: null };
    expect(lookProblem({ ...base, hat: "hat_santa" }, new Set())).toBe("그 모자는 아직 없어요.");
    expect(lookProblem({ ...base, hat: "hat_santa" }, new Set(["hat_santa"]))).toBeNull();
  });
});
