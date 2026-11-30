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
};
type HatMeta = Record<"se" | "ne" | "lie-face" | "lie-back", { w: number; h: number; anchor: Pt }>;

const CHARS = ["bear", "rabbit", "cat"] as const;
const metaOf = (c: string) => JSON.parse(readFileSync(`public/chars/${c}/meta.json`, "utf8")) as CharMeta;
const santa = JSON.parse(readFileSync("public/hats/santa/meta.json", "utf8")) as HatMeta;

const look = (c: string, hat: string | null = "hat_santa"): Look => ({ char: `char_${c}`, hood: "hood_bear", color: "color_palesky", hat, glasses: null, outfits: { ...DEFAULT_OUTFITS, night: null } });
const view = (c: string, pose: Pose, face: number, hat: string | null = "hat_santa"): CharView => ({ x: 1, y: 1, z: pose === "sleep" ? 0.5 : 0, face, pose, t: 0, look: look(c, hat) });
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
  });

  it("걷기 프레임 그림이 옷장의 모든 색과 옷으로 있다", () => {
    for (const c of CHARS) {
      const imgs = [...new Set(metaOf(c).se.walk.map((f) => f.img))].filter((i) => i !== "se");
      expect(imgs.length, c).toBeGreaterThan(0);
      for (const img of imgs)
        for (const key of [...Object.keys(COLORS), ...Object.keys(OUTFIT_FILLS)]) expect(existsSync(`public/chars/${c}/${img}-${key}.png`), `${c} ${img} ${key}`).toBe(true);
    }
  });

  it("앞모습으로 걸으면 프레임마다 그림을 바꾸고, 걷는 프레임에서는 모자·눈을 그만큼 내린다(meta.json 의 se.walk)", () => {
    for (const c of CHARS) {
      const m = metaOf(c);
      let t = 0;
      for (const f of m.se.walk) {
        const svg = markup({ ...view(c, "walk", 0), t: t + 1 });
        expect(image(svg, `/chars/${c}/${f.img}-color_palesky.png`), `${c} ${t}ms`).toEqual({ x: 0, y: 0, w: m.se.w, h: m.se.h });
        expect(image(svg, `/chars/${c}/se-eyes-open.png`)?.y, `${c} ${t}ms`).toBe(f.eyes);
        expect(image(svg, "/hats/santa/se.png")?.y, `${c} ${t}ms`).toBe(m.se.anchor[1] + f.head - santa.se.anchor[1]);
        t += f.ms;
      }
      // 한 바퀴 돌면 처음 프레임
      expect(markup({ ...view(c, "walk", 0), t: t + 1 })).toContain(`/chars/${c}/${m.se.walk[0].img}-color_palesky.png`);
      // 뒷모습은 걷기 프레임이 없어 서 있는 그림
      expect(markup({ ...view(c, "walk", -Math.PI / 2), t: 250 })).toContain(`/chars/${c}/ne-color_palesky.png`);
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

  it("산타 모자는 모자 칸의 옷이라 사야 쓴다", () => {
    expect(wearDef("hat_santa")?.slot).toBe("hat");
    expect(wearDef("hat_santa")?.free).toBeFalsy();
    const base = { hood: "hood_bear", color: "color_cream", glasses: null };
    expect(lookProblem({ ...base, hat: "hat_santa" }, new Set())).toBe("그 모자는 아직 없어요.");
    expect(lookProblem({ ...base, hat: "hat_santa" }, new Set(["hat_santa"]))).toBeNull();
  });
});
