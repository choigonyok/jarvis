import { existsSync, readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COLORS, DEFAULT_LOOKS, DEFAULT_OUTFITS, lookProblem, OUTFIT_FILLS, wearDef, type Look } from "../shared/look";
import { Character, type CharView, type Pose } from "../src/life/char";
import { STARTER } from "../shared/catalog";
import type { Placed } from "../shared/rules";
import { buildWorld } from "../src/life/spots";
import { awayFromViewer, Stage } from "../src/life/stage";
import { BACK_WEAR, dirOf, LIE_TILT, limbMove, lineColor, SpriteCharacter } from "../src/life/sprite";

type Pt = [number, number];
type Box = { at: Pt; w: number; h: number };
type WalkLayer = Box & { limb?: string; pivot?: Pt; head?: boolean; hide?: Box; edge?: Box };
type CharMeta = {
  se: { w: number; h: number; feet: Pt; anchor: Pt; walk: WalkLayer[] };
  ne: { w: number; h: number; feet: Pt; anchor: Pt; walk: WalkLayer[] };
  lie: Record<"face" | "back", { w: number; h: number; head: Pt; anchor: Pt }>;
  ears: { se: { w: number; h: number; anchor: Pt } };
};
type HatMeta = Record<"se-under" | "se-over" | "ne-under" | "ne-over" | "lie-face" | "lie-back", { w: number; h: number; anchor: Pt; byChar?: boolean }>;
type CapeMeta = Record<"se" | "ne", { w: number; h: number; anchor: Pt }>;

const CHARS = ["bear", "rabbit", "cat"] as const;
const metaOf = (c: string) => JSON.parse(readFileSync(`public/chars/${c}/meta.json`, "utf8")) as CharMeta;
const santa = JSON.parse(readFileSync("public/hats/santa/meta.json", "utf8")) as HatMeta;
const cape = JSON.parse(readFileSync("public/capes/santa/meta.json", "utf8")) as CapeMeta;

const look = (c: string, hat: string | null = "hat_santa", capeKey: string | null = null): Look => ({ char: `char_${c}`, hood: "hood_bear", color: "color_palesky", hat, cape: capeKey, glasses: null, outfits: { ...DEFAULT_OUTFITS, night: null } });
const view = (c: string, pose: Pose, face: number, hat: string | null = "hat_santa", capeKey: string | null = null): CharView => ({ x: 1, y: 1, z: pose === "sleep" ? 0.5 : 0, face, pose, t: 0, look: look(c, hat, capeKey) });
/** 서 있는 그림에서 쓰는 것을 얹는 점: 앞모습은 기준점, 뒷모습은 몸을 1시로 뒤집은 뒤 예전 기준점이 오는 자리(BACK_WEAR) */
const wearAt = (m: CharMeta, dir: "se" | "ne"): Pt => (dir === "se" ? m.se.anchor : [2 * m.ne.feet[0] - (m.ne.anchor[0] + BACK_WEAR[0]), m.ne.anchor[1] + BACK_WEAR[1]]);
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
    for (const k of ["se-under", "se-over", "ne-under", "ne-over", "lie-face", "lie-back"]) expect(existsSync(`public/hats/santa/${k}.png`), k).toBe(true);
    for (const c of CHARS) for (const color of Object.keys(COLORS)) for (const d of ["se", "ne"]) expect(existsSync(`public/chars/${c}/${d}-ears-${color}.png`), `${c} ${d} ears ${color}`).toBe(true);
    for (const k of ["se", "ne"]) expect(existsSync(`public/capes/santa/${k}.png`), k).toBe(true);
    for (const c of CHARS) for (const color of Object.keys(COLORS)) expect(existsSync(`public/chars/${c}/ears-se-${color}.png`), `${c} ears ${color}`).toBe(true);
  });

  it("생일 고깔모자를 쓰면 앞모습에서 가까운 귀를 기준점에 맞춰 모자 위에 얹는다(뒷모습·잘 때·모자 없을 때는 없다)", () => {
    for (const c of CHARS) {
      const m = metaOf(c);
      for (const face of [0, Math.PI / 2]) {
        const svg = markup(view(c, "stand", face, "hat_party"));
        const ears = image(svg, `/chars/${c}/ears-se-color_palesky.png`);
        expect(ears, `${c} ${face}`).toEqual({ x: m.se.anchor[0] - m.ears.se.anchor[0], y: m.se.anchor[1] - m.ears.se.anchor[1], w: m.ears.se.w, h: m.ears.se.h });
        expect(svg.indexOf("/hats/party/se.png")).toBeLessThan(svg.indexOf("/ears-se-"));
      }
      for (const face of [-Math.PI / 2, Math.PI]) expect(markup(view(c, "stand", face, "hat_party"))).not.toContain("/ears-se-");
      for (const face of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) expect(markup(view(c, "sleep", face, "hat_party"))).not.toContain("/ears-se-");
      expect(markup(view(c, "stand", 0, null))).not.toContain("/ears-se-");
      expect(markup(view(c, "stand", 0, "hat_santa"))).not.toContain("/ears-se-");
      expect(markup(view(c, "stand", 0, null, "cape_santa"))).not.toContain("/ears-se-");
    }
  });

  it("산타 모자는 귀 사이로 쓴다: 몸 틀에서 모자 아래 장·그 캐릭터의 귀·모자 위 장 차례로 캐릭터 기준점에 겹친다(서 있든 걷든)", () => {
    for (const c of CHARS) {
      const m = metaOf(c);
      for (const pose of ["stand", "walk"] as Pose[])
        for (const [dir, face] of [
          ["se", 0],
          ["se", Math.PI / 2],
          ["ne", -Math.PI / 2],
          ["ne", Math.PI],
        ] as const) {
          const svg = markup({ ...view(c, pose, face), t: 131 });
          const a = m[dir].anchor;
          for (const k of ["under", "over"] as const) {
            const p = santa[`${dir}-${k}`];
            expect(image(svg, `/hats/santa/${dir}-${k}.png`), `${c} ${pose} ${dir} ${k}`).toEqual({ x: a[0] - p.anchor[0], y: a[1] - p.anchor[1], w: p.w, h: p.h });
          }
          expect(image(svg, `/chars/${c}/${dir}-ears-color_palesky.png`)).toEqual({ x: 0, y: 0, w: m[dir].w, h: m[dir].h });
          const at = (path: string) => svg.indexOf(path);
          expect(at(`/hats/santa/${dir}-under`)).toBeLessThan(at(`/${dir}-ears-`));
          expect(at(`/${dir}-ears-`)).toBeLessThan(at(`/hats/santa/${dir}-over`));
          if (dir === "se") expect(at("/se-eyes-")).toBeLessThan(at("/hats/santa/"));
          if (dir === "ne") expect(svg.slice(0, at("/hats/santa/")).lastIndexOf("<g ")).toBe(svg.lastIndexOf(`<g transform="matrix(-1 0 0 1 ${2 * m.ne.feet[0]} 0)">`, at("/hats/santa/")));
        }
      for (const face of [0, Math.PI]) expect(markup(view(c, "sleep", face))).not.toContain("-ears-");
    }
  });

  it("걸으면 걷는 그림의 층을 meta.json 의 자리에 겹치고 팔·다리 층만 움직인다(어느 방향이든, 걸음마다 살짝 뜬다)", () => {
    const placeOf = (svg: string) => svg.match(/<g transform="translate\(([-0-9.]+) ([-0-9.]+)\)/)?.slice(1).map(Number);
    for (const c of CHARS)
      for (const [dir, face] of [
        ["se", 0],
        ["ne", -Math.PI / 2],
        ["se", Math.PI / 2],
        ["ne", Math.PI],
      ] as const) {
        const m = metaOf(c)[dir];
        const mid = markup({ ...view(c, "walk", face), t: 0 });
        const stride = markup({ ...view(c, "walk", face), t: 131 });
        // 서 있는 한 장 대신 층마다 한 장
        expect(stride).not.toContain(`/chars/${c}/${dir}-color_palesky.png`);
        m.walk.forEach((w, i) => expect(image(stride, `/chars/${c}/${dir}-w${i}-color_palesky.png`), `${c} ${dir} w${i}`).toEqual({ x: w.at[0], y: w.at[1], w: w.w, h: w.h }));
        // 층의 차례는 PSD 의 차례(아래에서 위로)
        const at = m.walk.map((_, i) => stride.indexOf(`/${dir}-w${i}-`));
        expect([...at].sort((a, b) => a - b)).toEqual(at);
        // 팔·다리만 움직이고, 두 발이 몸 밑을 지날 때(t 0)보다 발을 벌린 때 낮다
        const moved = (stride.match(/<g transform="(matrix\(1 |rotate\()[^"]*"><image/g) ?? []).length;
        expect(moved, `${c} ${dir}`).toBe(m.walk.filter((w) => w.limb).length);
        expect(placeOf(stride)![1], `${c} ${dir}`).toBeGreaterThan(placeOf(mid)![1]);
      }
  });

  it("팔·다리: 왼다리와 오른팔이 함께, 오른다리와 왼팔이 반대로 앞뒤로 가고, 팔은 어깨를 축으로 돌고 다리는 기울며 앞으로 내딛을 때 든다", () => {
    const m = metaOf("bear").se;
    const idx = (limb: string) => m.walk.findIndex((w) => w.limb === limb);
    const quarter = 1000 / 1.9 / 4;
    /** 다리 층의 기울기(skewX 의 tan)와 든 높이, 팔 층의 돈 각도(음수면 앞으로) */
    const skew = (limb: string, t: number) => Number(limbMove(m.walk, idx(limb), t)!.match(/^matrix\(1 0 ([-0-9.]+)/)![1]);
    const lift = (limb: string, t: number) => -Number(limbMove(m.walk, idx(limb), t)!.match(/ ([-0-9.]+)\)$/)![1]);
    const turn = (limb: string, t: number) => Number(limbMove(m.walk, idx(limb), t)!.match(/^rotate\(([-0-9.]+) /)![1]);
    expect(skew("leg_l", quarter)).toBeGreaterThan(0.3);
    expect(skew("leg_r", quarter)).toBeLessThan(-0.3);
    expect(turn("arm_r", quarter)).toBeLessThan(-10);
    // 먼 팔(앞모습의 왼팔)은 가까운 팔과 반대로: 몸 뒤로(시계 방향, 아래 끝이 몸 쪽으로) 갈 때는 가까운 팔만큼, 몸 밖으로 나갈 때는 0.3배
    // (그려진 먼 팔은 몸에 가린 쪽이 평평해 많이 나가면 끝이 뾰족한 가시처럼 보인다)
    expect(turn("arm_l", quarter)).toBeGreaterThan(0);
    expect(turn("arm_l", 3 * quarter)).toBeLessThan(0);
    expect(Math.abs(turn("arm_l", quarter))).toBeCloseTo(Math.abs(turn("arm_r", quarter)));
    expect(Math.abs(turn("arm_l", 3 * quarter))).toBeCloseTo(Math.abs(turn("arm_r", 3 * quarter)) * 0.3);
    // 뒷모습의 먼 팔(오른팔)도 몸 밖으로는 0.3배
    {
      const nw = metaOf("bear").ne.walk;
      const far = nw.findIndex((w) => w.limb === "arm_r");
      const near = nw.findIndex((w) => w.limb === "arm_l");
      const bt = (i: number, t: number) => Number(limbMove(nw, i, t, true)!.match(/^rotate\(([-0-9.]+) /)![1]);
      const out = [quarter, 3 * quarter].find((t) => bt(far, t) < 0)!;
      const inn = [quarter, 3 * quarter].find((t) => bt(far, t) > 0)!;
      expect(Math.abs(bt(far, out))).toBeCloseTo(Math.abs(bt(near, out)) * 0.3);
      expect(Math.abs(bt(far, inn))).toBeCloseTo(Math.abs(bt(near, inn)));
    }
    // 앞으로 가는 동안(뒤에서 앞으로) 든다: 왼다리는 t 0 에서 앞으로 가는 중, 오른다리는 땅에
    expect(lift("leg_l", 0)).toBeGreaterThan(10);
    expect(lift("leg_r", 0)).toBeCloseTo(0);
    expect(lift("leg_r", 2 * quarter)).toBeGreaterThan(10);
    // 팔은 어깨(몸에 붙은 점)를 축으로
    const arm = m.walk[idx("arm_r")];
    expect(limbMove(m.walk, idx("arm_r"), quarter)).toMatch(new RegExp(` ${arm.pivot![0]} ${arm.pivot![1]}\\)$`));
    // 흔들지 않는 층(몸·머리)은 움직임이 없다
    m.walk.forEach((w, i) => !w.limb && expect(limbMove(m.walk, i, quarter)).toBeNull());
    // 뒷모습의 팔은 덜 돈다(멀어지며 걸을 때 팔의 앞뒤는 거의 화면 안팎이라): 가까운 팔(왼팔) 10° 까지
    const ne = metaOf("bear").ne;
    const near = ne.walk.findIndex((w) => w.limb === "arm_l");
    const backTurn = (t: number) => Number(limbMove(ne.walk, near, t, true)!.match(/^rotate\(([-0-9.]+) /)![1]);
    expect(Math.abs(backTurn(quarter))).toBeGreaterThan(8);
    expect(Math.abs(backTurn(quarter))).toBeLessThanOrEqual(10);
    expect(Math.abs(Number(limbMove(ne.walk, near, quarter)!.match(/^rotate\(([-0-9.]+) /)![1]))).toBeGreaterThan(20);
    // 화면도 뒷모습이면 덜 돌린 값을 쓴다
    const svg = markup({ ...view("bear", "walk", -Math.PI / 2), t: quarter });
    expect(svg).toContain(`rotate(${(-backTurn(quarter)).toFixed(2) === "-0.00" ? "0.00" : (Number(limbMove(ne.walk, near, quarter, true)!.match(/^rotate\(([-0-9.]+) /)![1])).toFixed(2)} ${ne.walk[near].pivot![0]} ${ne.walk[near].pivot![1]})`);
  });

  it("뒷모습(등을 보이는 쪽)의 판단이 손그림 캐릭터의 뒷모습 그림 방향과 같다", () => {
    const angles = [...Array.from({ length: 629 }, (_, i) => -Math.PI + i * 0.01), ...Array.from({ length: 9 }, (_, i) => -Math.PI + (i * Math.PI) / 4)];
    for (const f of angles) expect(awayFromViewer(f), `${f}`).toBe(dirOf(f) === "ne" || dirOf(f) === "nw");
    // 화면 오른쪽으로 똑바로 가는 길(격자 대각선)은 뒷모습
    expect(awayFromViewer(Math.atan2(-1, 1))).toBe(true);
  });

  it("걷다 멈추면: 앞모습으로 걸었으면 보는 사람 쪽으로 돌아서고, 등을 보이며 걸었으면 그 쪽을 그대로 본다", () => {
    const starter = (): Placed[] => STARTER.map((s, i) => ({ id: `s${i}`, key: s.key, x: s.x, y: s.y, turn: s.turn ?? 0, wall: s.wall ?? null }));
    const noon = Date.parse("2026-11-30T12:00:00+09:00");
    const world = buildWorld(7, starter());
    let away = 0;
    let toward = 0;
    for (let cx = 0; cx < 7; cx++)
      for (let cy = 0; cy < 7; cy++) {
        if (!world.walkable(cx, cy)) continue;
        const stage = new Stage("home-walk", buildWorld(7, starter()), new Set());
        stage.setActors([{ id: "sky", name: "하늘", look: DEFAULT_LOOKS[0], guest: false, waiting: false }]);
        stage.offset = noon - Date.now();
        if (!stage.command("sky", { x: cx + 0.5, y: cy + 0.5 })) continue;
        const arrive = stage.arrivalOf("sky")!;
        // 멈추기 바로 전에 걷던 모습의 방향(그 방향의 그림이 보였다)
        stage.offset += arrive - 30 - stage.now();
        stage.tick();
        const walking = stage.view("sky")!;
        if (walking.pose !== "walk") continue;
        const last = walking.face;
        stage.offset += arrive + 3000 - stage.now();
        stage.tick();
        const v = stage.view("sky")!;
        expect(v.pose, `${cx},${cy}`).toBe("stand");
        if (awayFromViewer(last)) {
          away++;
          expect(dirOf(v.face), `${cx},${cy}`).toBe(dirOf(last));
        } else {
          toward++;
          expect(Math.cos(v.face - Math.PI / 4), `${cx},${cy}`).toBeCloseTo(1);
        }
      }
    expect(away).toBeGreaterThan(2);
    expect(toward).toBeGreaterThan(2);
  });

  it("먼 팔은 흔들려 몸 안쪽으로 들어가면 몸 뒤로 간다 - 가려질 몸 자리 그림을 마스크로, 팔과 함께 돌지 않게", () => {
    for (const c of CHARS)
      for (const [dir, face] of [
        ["se", 0],
        ["ne", -Math.PI / 2],
      ] as const) {
        const m = metaOf(c)[dir];
        // 팔 둘 중 먼저(아래에) 그린 것이 먼 팔이고 그 층만 가려질 자리를 가진다
        const arms = m.walk.flatMap((w, i) => (w.limb?.startsWith("arm") ? [i] : []));
        expect(m.walk.flatMap((w, i) => (w.hide ? [i] : [])), `${c} ${dir}`).toEqual([arms[0]]);
        const i = arms[0];
        const hide = m.walk[i].hide!;
        expect(existsSync(`public/chars/${c}/${dir}-w${i}-hide.png`), `${c} ${dir}`).toBe(true);
        const svg = markup({ ...view(c, "walk", face), t: 131 });
        const mask = svg.match(/<mask id="([^"]+)"[^>]*>(.*?)<\/mask><g mask="url\(#([^)]+)\)"><g transform="rotate\(/);
        expect(mask, `${c} ${dir}`).not.toBeNull();
        expect(mask![3]).toBe(mask![1]);
        // 마스크 안: 온통 보이게 칠한 바탕 위에 가려질 자리(몸 그림의 좌표, 돌리지 않는다)
        expect(mask![2]).toContain('fill="#fff"');
        expect(image(mask![2], `/chars/${c}/${dir}-w${i}-hide.png`), `${c} ${dir}`).toEqual({ x: hide.at[0], y: hide.at[1], w: hide.w, h: hide.h });
        // 그 안의 층이 먼 팔
        expect(svg.slice(svg.indexOf(`url(#${mask![1]})`)).match(/-w(\d+)-color_palesky/)![1]).toBe(String(i));
        // 선이 없는 칠 가장자리의 선: edge 그림 모양으로 선 색을 칠한 판을 팔과 함께 돌리고, 몸 자리 전부(body 그림)를 가린다
        const edge = m.walk[i].edge!;
        expect(existsSync(`public/chars/${c}/${dir}-w${i}-body.png`), `${c} ${dir}`).toBe(true);
        expect(existsSync(`public/chars/${c}/${dir}-w${i}-edge.png`), `${c} ${dir}`).toBe(true);
        const body = svg.match(new RegExp(`<mask id="${mask![1]}-body"[^>]*>(.*?)</mask>`));
        expect(image(body![1], `/chars/${c}/${dir}-w${i}-body.png`), `${c} ${dir}`).toEqual({ x: hide.at[0], y: hide.at[1], w: hide.w, h: hide.h });
        const shape = svg.match(new RegExp(`<mask id="${mask![1]}-edge"[^>]*>(.*?)</mask>`));
        expect(image(shape![1], `/chars/${c}/${dir}-w${i}-edge.png`), `${c} ${dir}`).toEqual({ x: edge.at[0], y: edge.at[1], w: edge.w, h: edge.h });
        const lined = svg.match(new RegExp(`<g mask="url\\(#${mask![1]}-body\\)"><g transform="(rotate\\([^"]+)"><rect x="${edge.at[0]}" y="${edge.at[1]}" width="${edge.w}" height="${edge.h}" fill="([^"]+)" mask="url\\(#${mask![1]}-edge\\)"`));
        expect(lined, `${c} ${dir}`).not.toBeNull();
        expect(lined![1]).toBe(limbMove(m.walk, i, 131, dir === "ne"));
        expect(lined![2]).toBe(lineColor("color_palesky"));
        expect((svg.match(/<mask /g) ?? []).length, `${c} ${dir}`).toBe(3);
      }
    // 선 색은 몸 색의 0.8배, 옷을 입으면 옷 색의 0.8배
    expect(lineColor("color_cream")).toBe("rgb(194,184,166)");
    const dressed = markup({ ...view("cat", "walk", 0), t: 131, outfit: "outfit_pj_stripe" });
    expect(dressed).toContain(`fill="${lineColor("outfit_pj_stripe")}"`);
    expect(lineColor("outfit_pj_stripe")).toBe("rgb(166,182,196)");
    // 서 있으면 층을 나누지 않아 마스크도 없다
    expect(markup({ ...view("cat", "stand", 0), t: 131 })).not.toContain("<mask");
  });

  it("걷는 그림의 층 파일이 모든 색으로, 머리만 있는 층이 아니면 모든 옷으로 있다 - 옷을 입으면 그 층은 옷 그림만", () => {
    for (const c of CHARS)
      for (const dir of ["se", "ne"] as const) {
        const m = metaOf(c)[dir];
        // 앞모습은 팔·다리 둘씩, 뒷모습은 팔 둘·다리 하나(PSD 에 하나만 그렸다)
        expect(m.walk.filter((w) => w.limb).map((w) => w.limb).sort(), `${c} ${dir}`).toEqual(dir === "se" ? ["arm_l", "arm_r", "leg_l", "leg_r"] : ["arm_l", "arm_r", "leg_l"]);
        expect(m.walk.at(-1)?.head, `${c} ${dir}`).toBe(true);
        m.walk.forEach((w, i) => {
          for (const color of Object.keys(COLORS)) expect(existsSync(`public/chars/${c}/${dir}-w${i}-${color}.png`), `${c} ${dir} w${i} ${color}`).toBe(true);
          for (const o of Object.keys(OUTFIT_FILLS)) expect(existsSync(`public/chars/${c}/${dir}-w${i}-${o}.png`), `${c} ${dir} w${i} ${o}`).toBe(!w.head);
        });
      }
    const svg = markup({ ...view("cat", "walk", 0), t: 131, outfit: "outfit_pj_stripe" });
    const m = metaOf("cat").se;
    m.walk.forEach((w, i) => {
      expect(svg.includes(`/se-w${i}-outfit_pj_stripe.png`), `w${i}`).toBe(!w.head);
      expect(svg.includes(`/se-w${i}-color_palesky.png`), `w${i}`).toBe(Boolean(w.head));
    });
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
        const hat = image(svg, `/hats/santa/${dir}-under.png`);
        const a = m[dir].anchor;
        const p = santa[`${dir}-under`];
        expect(hat, `${c} ${dir}`).toEqual({ x: a[0] - p.anchor[0], y: a[1] - p.anchor[1], w: p.w, h: p.h });
      }
    }
  });

  it("뒷모습 그림(PSD 의 back)은 11시를 본다: 1시에는 몸을 발 축으로 뒤집고 쓰는 것은 그대로, 11시에는 몸은 그대로 쓰는 것을 뒤집는다", () => {
    const outerFlip = (svg: string) => /<g transform="translate\([^"]*scale\(-1 /.test(svg);
    for (const c of CHARS) {
      const m = metaOf(c);
      const turn = `matrix(-1 0 0 1 ${2 * m.ne.feet[0]} 0)`;
      for (const pose of ["stand", "walk"] as Pose[]) {
        const one = markup({ ...view(c, pose, -Math.PI / 2, "hat_party"), t: 131 });
        const eleven = markup({ ...view(c, pose, Math.PI, "hat_party"), t: 131 });
        // 몸(옷·걷는 층 포함)은 한 번 더 뒤집는 묶음 안
        expect(one, `${c} ${pose}`).toContain(`<g transform="${turn}">`);
        expect(eleven, `${c} ${pose}`).toContain(`<g transform="${turn}">`);
        // 1시: 바깥은 뒤집지 않아 몸만 뒤집히고 모자는 그대로, 11시: 바깥을 뒤집어 몸은 그대로·모자는 뒤집힌다
        expect(outerFlip(one), `${c} ${pose}`).toBe(false);
        expect(outerFlip(eleven), `${c} ${pose}`).toBe(true);
        // 모자는 몸 묶음 밖
        const body = one.slice(one.indexOf(`<g transform="${turn}">`));
        expect(body.indexOf("/hats/party/")).toBeGreaterThan(body.indexOf("</g>"));
      }
      // 앞모습에는 뒤집는 묶음이 없다
      expect(markup(view(c, "stand", 0))).not.toContain("matrix(-1 ");
    }
    // 뒷모습 그림의 앞은 그림의 왼쪽: 같은 박자에 앞모습과 반대로 기울인다
    const ne = metaOf("bear").ne;
    const leg = ne.walk.findIndex((w) => w.limb === "leg_l");
    const k = (back: boolean) => Number(limbMove(ne.walk, leg, 131, back)!.match(/^matrix\(1 0 ([-0-9.]+)/)![1]);
    expect(k(true)).toBeCloseTo(-k(false));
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
        // 머리 가운데를 축으로 베개에 기대게 돌린다: 뒤집은 그림은 반대로 돌려 같은 자세
        expect(svg, `${c} ${face}`).toContain(`rotate(${flipped ? -LIE_TILT : LIE_TILT})`);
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

  it("손으로 그린 침대가 정한 기울기(tilt)가 있으면 LIE_TILT 대신 그것으로 돌린다(뒤집은 그림은 반대로)", () => {
    for (const [face, flipped] of [
      [Math.PI / 2, false],
      [0, true],
      [-Math.PI / 2, false],
      [Math.PI, true],
    ] as [number, boolean][]) {
      const svg = markup({ ...view("bear", "sleep", face), tilt: 10.25 });
      expect(svg, `${face}`).toContain(`rotate(${flipped ? -10.25 : 10.25})`);
    }
  });

  it("나눠 그리기: body 는 몸만(말풍선 없음), bubble 은 말풍선만(그림 없음) - 이불 조각이 말풍선을 덮지 않게", () => {
    const v: CharView = { ...view("cat", "sleep", 0), bubble: "zz" };
    const whole = renderToStaticMarkup(<svg>{Character({ v, id: "t" })}</svg>);
    const body = renderToStaticMarkup(<svg>{Character({ v, id: "t", part: "body" })}</svg>);
    const bubble = renderToStaticMarkup(<svg>{Character({ v, id: "t", part: "bubble" })}</svg>);
    expect(whole).toContain("Z z");
    expect(whole).toContain("/chars/cat/lie-face-");
    expect(body).toContain("/chars/cat/lie-face-");
    expect(body).not.toContain("Z z");
    expect(bubble).toContain("Z z");
    expect(bubble).not.toContain("<image");
    // 서 있는 사람도 같다
    const stand: CharView = { ...view("bear", "stand", Math.PI / 2), bubble: "note" };
    expect(renderToStaticMarkup(<svg>{Character({ v: stand, id: "t", part: "body" })}</svg>)).not.toContain("♪");
    expect(renderToStaticMarkup(<svg>{Character({ v: stand, id: "t", part: "bubble" })}</svg>)).not.toContain("<image");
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
        const wa = wearAt(m, dir);
        expect(image(svg, `/capes/santa/${dir}.png`), `${c} ${dir}`).toEqual({ x: wa[0] - cape[dir].anchor[0], y: wa[1] - cape[dir].anchor[1], w: cape[dir].w, h: cape[dir].h });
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

describe("생일 고깔모자와 외계인 선글라스", () => {
  const party = JSON.parse(readFileSync("public/hats/party/meta.json", "utf8")) as HatMeta;
  const alien = JSON.parse(readFileSync("public/glasses/alien/meta.json", "utf8")) as HatMeta;
  const wearing = (c: string, pose: Pose, face: number, hat: string | null, glasses: string | null): CharView => ({ ...view(c, pose, face, hat), look: { ...look(c, hat), glasses } });
  const STAND = [
    ["se", 0],
    ["ne", -Math.PI / 2],
  ] as const;
  const SLEEP = [
    ["face", Math.PI / 2],
    ["back", -Math.PI / 2],
  ] as const;
  /** 캐릭터마다 판 그림이 있는 방향은 <방향>-<캐릭터>.png */
  const file = (dir: string, meta: HatMeta, v: keyof HatMeta, c: string) => `${dir}/${v}${meta[v].byChar ? `-${c}` : ""}.png`;

  it("네 방향 그림이 있고, 뒷모습·누운 얼굴 고깔은 캐릭터마다 따로다", () => {
    for (const v of ["se", "ne", "lie-face", "lie-back"] as const) {
      for (const c of CHARS) expect(existsSync(`public${file("/hats/party", party, v, c)}`), `${v} ${c}`).toBe(true);
      expect(existsSync(`public/glasses/alien/${v}.png`), v).toBe(true);
    }
    expect(party.ne.byChar && party["lie-face"].byChar).toBe(true);
  });

  it("토끼는 긴 귀가 모자 앞에 와서 뒷모습·누운 얼굴 고깔이 귀 모양대로 파여 있다(곰·고양이는 사용자가 그린 그대로)", () => {
    /** 보이는 화소 수 */
    const opaque = (path: string) => {
      const { data } = PNG.sync.read(readFileSync(path));
      let n = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 20) n++;
      return n;
    };
    for (const v of ["ne", "lie-face"]) {
      const bear = readFileSync(`public/hats/party/${v}-bear.png`);
      expect(bear.equals(readFileSync(`public/hats/party/${v}-cat.png`)), v).toBe(true);
      expect(opaque(`public/hats/party/${v}-rabbit.png`), v).toBeLessThan(opaque(`public/hats/party/${v}-bear.png`) * 0.95);
    }
  });

  it("서 있으면 선글라스는 눈 위·모자 아래, 고깔은 기준점에 맞춰 얹고 앞모습에서는 가까운 귀를 그 위에 얹는다", () => {
    for (const c of CHARS) {
      const m = metaOf(c);
      for (const [dir, face] of STAND) {
        const svg = markup(wearing(c, "stand", face, "hat_party", "glasses_alien"));
        const wa = wearAt(m, dir);
        expect(image(svg, `/glasses/alien/${dir}.png`), `${c} ${dir}`).toEqual({ x: wa[0] - alien[dir].anchor[0], y: wa[1] - alien[dir].anchor[1], w: alien[dir].w, h: alien[dir].h });
        const hat = file("/hats/party", party, dir, c);
        expect(image(svg, hat), `${c} ${dir}`).toEqual({ x: wa[0] - party[dir].anchor[0], y: wa[1] - party[dir].anchor[1], w: party[dir].w, h: party[dir].h });
        const at = (path: string) => svg.indexOf(path);
        expect(at(`/chars/${c}/${dir}-color_palesky.png`)).toBeLessThan(at("/glasses/alien/"));
        expect(at("/glasses/alien/")).toBeLessThan(at(hat));
        if (dir === "se") {
          expect(at(`/chars/${c}/se-eyes-`)).toBeLessThan(at("/glasses/alien/"));
          expect(at(hat)).toBeLessThan(at(`/chars/${c}/ears-se-`));
        } else expect(svg).not.toContain("/ears-se-");
      }
    }
  });

  it("자면 누운 그림의 기준점에 선글라스와 고깔을 얹는다(얼굴은 이마에 올린 선글라스, 뒤통수는 코가 보이는 선글라스)", () => {
    for (const c of CHARS) {
      const m = metaOf(c);
      for (const [side, face] of SLEEP) {
        const svg = markup(wearing(c, "sleep", face, "hat_party", "glasses_alien"));
        const v = `lie-${side}` as const;
        expect(image(svg, `/glasses/alien/${v}.png`), `${c} ${side}`).toEqual({ x: m.lie[side].anchor[0] - alien[v].anchor[0], y: m.lie[side].anchor[1] - alien[v].anchor[1], w: alien[v].w, h: alien[v].h });
        const hat = file("/hats/party", party, v, c);
        expect(image(svg, hat), `${c} ${side}`).toEqual({ x: m.lie[side].anchor[0] - party[v].anchor[0], y: m.lie[side].anchor[1] - party[v].anchor[1], w: party[v].w, h: party[v].h });
        expect(svg.indexOf("/glasses/alien/")).toBeLessThan(svg.indexOf(hat));
        expect(svg).not.toContain("/ears-se-");
      }
    }
  });

  it("그림이 없는 안경과 안경을 안 쓴 사람에게는 안경 그림이 없다", () => {
    for (const glasses of ["glasses_sun", null])
      for (const pose of ["stand", "sleep"] as Pose[]) expect(markup(wearing("bear", pose, 0, null, glasses))).not.toContain("/glasses/");
  });

  it("고깔모자는 모자 칸, 외계인 선글라스는 안경 칸의 옷이라 사야 쓴다", () => {
    expect(wearDef("hat_party")?.slot).toBe("hat");
    expect(wearDef("glasses_alien")?.slot).toBe("glasses");
    const base = { hood: "hood_bear", color: "color_cream" };
    expect(lookProblem({ ...base, hat: "hat_party", glasses: null }, new Set())).toBe("그 모자는 아직 없어요.");
    expect(lookProblem({ ...base, hat: null, glasses: "glasses_alien" }, new Set())).toBe("그 안경은 아직 없어요.");
    expect(lookProblem({ ...base, hat: "glasses_alien", glasses: null }, new Set(["glasses_alien"]))).toBe("그 모자는 아직 없어요.");
    expect(lookProblem({ ...base, hat: "hat_party", glasses: "glasses_alien" }, new Set(["hat_party", "glasses_alien"]))).toBeNull();
  });
});
