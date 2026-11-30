// 서 있는 그림(char-sprites.mjs) 밖의 그림을 PSD 에서 뽑는다: 침대에 누운 모습과, 머리에 쓰거나 몸에 두르는 것(모자·망토).
// 서 있는 그림과 같은 비율 K, 같은 선 굵기, 같은 선 색(몸 색을 LINE 만큼 어둡게)으로 만든다.
//
//   누운 모습: node --experimental-strip-types scripts/char-poses.mjs lie <누워용.psd>
//     레이어 "곰눕2·토끼눕2·고냥눕2"(얼굴이 보임: 머리가 오른쪽 위, 발이 왼쪽 아래)와
//     "곰눕·토끼눕·고냥눕"(뒤통수가 보임: 머리가 왼쪽 아래, 발이 오른쪽 위)
//     → public/chars/{bear,rabbit,cat}/lie-{face,back}-<색>.png, 각 폴더 meta.json 의 lie
//   모자 위 귀: node --experimental-strip-types scripts/char-poses.mjs ears <모자위귀.psd>
//     레이어 "곰귀·토끼귀·고양귀"(앞모습에서 모자에 가려지는 쪽 귀를 모자 위로 다시 그린 것)
//     → public/chars/{bear,rabbit,cat}/ears-se-<색>.png, 각 폴더 meta.json 의 ears(크기·기준점)
//   쓰는 것: node --experimental-strip-types scripts/char-poses.mjs wear <그림.psd> <폴더> [--no-ink] <방향>=<레이어> …
//     방향은 se(앞모습)·ne(뒷모습)·lie-face(누운 얼굴)·lie-back(누운 뒤통수), 그린 방향만 준다.
//     --no-ink: 그림의 검은 선이 캐릭터 몸의 선을 따라 그린 것이면 빼서, 아래 몸 그림의 선(몸 색의 어두운 색)이 보이게 한다.
//     산타 모자: … wear <산타.psd> hats/santa se=stand ne=stand2 lie-face=sleep2 lie-back=sleep1
//     산타 망토: … wear <산타망토.psd> capes/santa --no-ink "se=망또 앞" "ne=망또 뒤"
//     → public/<폴더>/<방향>.png, meta.json(방향마다 크기·기준점)
//
// 기준점(anchor): 이름이 head_anchor 로 시작하는 점 레이어의 가운데. 캐릭터 PSD 에 하나(head_anchor_1), 쓰는 것의 PSD 에는
// 서 있는 모습용(head_anchor_stand… 또는 head_anchor_1)과 누운 모습용(head_anchor_sleep…)이 있다. 화면은 캐릭터 그림의 기준점에
// 쓰는 것의 기준점을 겹쳐 놓는다. 세 캐릭터는 같은 몸에 머리·귀만 달라 그림 하나가 모두에게 맞는다.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { initializeCanvas, readPsd } from "ag-psd";
import { PNG } from "pngjs";
import { COLORS } from "../shared/look.ts";

/** PSD 1px → 그림 K px(서 있는 그림과 같다) */
const K = 300 / 881;
/** 선을 두껍게 하는 반지름(원본 px) */
const THICK = 2;
/** 선 색: 몸 색을 LINE 만큼 어둡게 */
const LINE = Number(process.env.LINE ?? 0.35);
/** 눈 색(서 있는 그림의 눈과 같다) */
const EYE = [0x3a, 0x2e, 0x2a];
/** 누운 얼굴(눕2)의 눈·코 자리(PSD px). 이 안에 다 든 잉크 덩어리는 선이 아니라 눈이라 눈 색으로, 눈 굵기로 칠한다. */
const FACE = { x0: 430, y0: 290, x1: 600, y1: 420 };
/** 누운 모습의 머리 가운데(PSD px): 화면이 이 점을 베개 위에 놓는다. 세 캐릭터가 같다. */
const HEAD = { face: [500, 517], back: [475, 508] };
/** 누운 머리의 반지름(PSD px): 말풍선을 머리 위에 띄운다 */
const HEAD_R = 280;

const darken = (rgb, k) => rgb.map((v) => Math.round(v * (1 - k)));
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

initializeCanvas(
  () => {
    throw new Error("캔버스는 쓰지 않는다");
  },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
);

function open(file) {
  const psd = readPsd(readFileSync(file), { useImageData: true });
  const all = [];
  (function walk(ls) {
    for (const l of ls ?? []) {
      all.push(l);
      if (l.children) walk(l.children);
    }
  })(psd.children);
  /** 레이어를 PSD 캔버스 크기의 RGBA 로(레이어의 자리·불투명도 반영) */
  const canvas = (name) => {
    const l = typeof name === "string" ? all.find((a) => a.name === name) : all.find((a) => name.test(a.name ?? ""));
    if (!l?.imageData) throw new Error(`레이어 ${name} 가 없어요`);
    const out = new Uint8ClampedArray(psd.width * psd.height * 4);
    const { width: w, height: h, data } = l.imageData;
    const op = l.opacity ?? 1;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const X = x + (l.left ?? 0);
        const Y = y + (l.top ?? 0);
        if (X < 0 || Y < 0 || X >= psd.width || Y >= psd.height) continue;
        const i = (y * w + x) * 4;
        const o = (Y * psd.width + X) * 4;
        out[o] = data[i];
        out[o + 1] = data[i + 1];
        out[o + 2] = data[i + 2];
        out[o + 3] = Math.round(data[i + 3] * op);
      }
    return out;
  };
  return { W: psd.width, H: psd.height, canvas };
}

/** 그려진 범위(투명도 20 넘는 곳) */
function bbox(rgba, W, H) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (rgba[(y * W + x) * 4 + 3] > 20) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw new Error("빈 레이어예요");
  return { x0, y0, x1, y1 };
}

/** 기준점 레이어의 가운데(PSD px) */
function anchorOf(rgba, W, H) {
  const b = bbox(rgba, W, H);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

/** 원 모양으로 넓힌 마스크 */
function dilate(mask, W, H, r) {
  const out = new Uint8Array(mask.length);
  const offs = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) offs.push([dx, dy]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      for (const [dx, dy] of offs) {
        const X = x + dx;
        const Y = y + dy;
        if (X >= 0 && Y >= 0 && X < W && Y < H) out[Y * W + X] = 1;
      }
    }
  return out;
}

/** crop 을 비율 k 로 줄인다(넓이 평균, 투명도를 곱해 섞기) */
function shrink(rgba, W, crop, k) {
  const ow = Math.round((crop.x1 - crop.x0) * k);
  const oh = Math.round((crop.y1 - crop.y0) * k);
  const out = new PNG({ width: ow, height: oh });
  const step = 1 / k;
  for (let oy = 0; oy < oh; oy++)
    for (let ox = 0; ox < ow; ox++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      const sx0 = crop.x0 + ox * step;
      const sy0 = crop.y0 + oy * step;
      for (let sy = Math.floor(sy0); sy < Math.ceil(sy0 + step); sy++)
        for (let sx = Math.floor(sx0); sx < Math.ceil(sx0 + step); sx++) {
          const i = (sy * W + sx) * 4;
          const al = (rgba[i + 3] ?? 0) / 255;
          r += rgba[i] * al;
          g += rgba[i + 1] * al;
          b += rgba[i + 2] * al;
          a += al;
          n++;
        }
      const o = (oy * ow + ox) * 4;
      out.data[o] = a ? Math.round(r / a) : 0;
      out.data[o + 1] = a ? Math.round(g / a) : 0;
      out.data[o + 2] = a ? Math.round(b / a) : 0;
      out.data[o + 3] = Math.round((a / n) * 255);
    }
  return out;
}

/** PSD px 의 점 → 그림 px */
const toSprite = (p, crop) => [Math.round((p[0] - crop.x0) * K), Math.round((p[1] - crop.y0) * K)];

/** 잉크(어두운 선) 마스크 */
function inkOf(rgba, n) {
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    ink[i] = rgba[o + 3] > 40 && rgba[o] < 90 && rgba[o + 1] < 90 && rgba[o + 2] < 90 ? 1 : 0;
  }
  return ink;
}

/** box 안에 다 든 잉크 덩어리(이웃 2px 안을 한 덩어리로) */
function inkInside(ink, W, H, box) {
  const seen = new Uint8Array(ink.length);
  const out = new Uint8Array(ink.length);
  for (let s = 0; s < ink.length; s++) {
    if (seen[s] || !ink[s]) continue;
    const part = [];
    const stack = [s];
    seen[s] = 1;
    let inside = true;
    while (stack.length) {
      const j = stack.pop();
      part.push(j);
      const x = j % W;
      const y = (j - x) / W;
      if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) inside = false;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          const k = Y * W + X;
          if (!seen[k] && ink[k]) {
            seen[k] = 1;
            stack.push(k);
          }
        }
    }
    if (inside) for (const j of part) out[j] = 1;
  }
  return out;
}

/** meta.json 에 더해 쓴다(다른 스크립트가 쓴 값은 둔다) */
function mergeMeta(path, add) {
  const old = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  const next = { ...old, ...add };
  writeFileSync(path, JSON.stringify(next, null, 2));
  return next;
}

/** 몸처럼 칠한다: 두껍게 한 선은 몸 색을 LINE 만큼 어둡게, 그 밖의 그린 곳은 몸 색(eyes 가 있으면 그곳은 눈 색) */
function paint(rgba, thick, c, eyes) {
  const n = thick.length;
  const dark = darken(c, LINE);
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    if (eyes?.[i]) out.set([...EYE, 255], i * 4);
    else if (thick[i]) out.set([...dark, 255], i * 4);
    else if (rgba[i * 4 + 3] > 0) out.set([...c, rgba[i * 4 + 3]], i * 4);
  }
  return out;
}

const LIE_CHARS = [
  ["bear", "곰"],
  ["rabbit", "토끼"],
  ["cat", "고냥"],
];
const LIE_POSES = [
  ["face", "눕2"],
  ["back", "눕"],
];

/** 누운 모습: 캐릭터마다 두 방향 × 옷장의 색. 얼굴 방향은 눈·코를 눈 색으로. */
function lie(file) {
  const { W, H, canvas } = open(file);
  const n = W * H;
  const anchor = anchorOf(canvas(/^head_anchor/), W, H);
  for (const [char, prefix] of LIE_CHARS) {
    const outDir = join("public/chars", char);
    mkdirSync(outDir, { recursive: true });
    const lieMeta = {};
    for (const [pose, suffix] of LIE_POSES) {
      const rgba = canvas(`${prefix}${suffix}`);
      const ink = inkOf(rgba, n);
      const eyes = pose === "face" ? inkInside(ink, W, H, FACE) : new Uint8Array(n);
      const line = ink.map((v, i) => (v && !eyes[i] ? 1 : 0));
      const thick = dilate(line, W, H, THICK);
      const eyeThick = dilate(eyes, W, H, 1);
      const b = bbox(rgba, W, H);
      const pad = THICK + 4;
      const crop = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
      for (const [key, col] of Object.entries(COLORS))
        writeFileSync(join(outDir, `lie-${pose}-${key}.png`), PNG.sync.write(shrink(paint(rgba, thick, hex(col.base), eyeThick), W, crop, K)));
      const w = Math.round((crop.x1 - crop.x0) * K);
      const h = Math.round((crop.y1 - crop.y0) * K);
      const head = toSprite(HEAD[pose], crop);
      lieMeta[pose] = { w, h, head, headR: Math.round(HEAD_R * K), anchor: toSprite(anchor, crop) };
    }
    const meta = mergeMeta(join(outDir, "meta.json"), { lie: lieMeta });
    console.log(char, JSON.stringify(meta.lie));
  }
}

const EAR_LAYERS = [
  ["bear", "곰귀"],
  ["rabbit", "토끼귀"],
  ["cat", "고양귀"],
];

/** 모자 위 귀: 캐릭터마다 앞모습의 가까운 귀를 몸처럼 옷장의 색으로 칠하고, 기준점과 함께 */
function ears(file) {
  const { W, H, canvas } = open(file);
  const anchor = anchorOf(canvas(/^head_anchor/), W, H);
  for (const [char, layer] of EAR_LAYERS) {
    const rgba = canvas(layer);
    const thick = dilate(inkOf(rgba, W * H), W, H, THICK);
    const b = bbox(rgba, W, H);
    const pad = THICK + 4;
    const crop = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
    const outDir = join("public/chars", char);
    for (const [key, col] of Object.entries(COLORS))
      writeFileSync(join(outDir, `ears-se-${key}.png`), PNG.sync.write(shrink(paint(rgba, thick, hex(col.base)), W, crop, K)));
    const se = { w: Math.round((crop.x1 - crop.x0) * K), h: Math.round((crop.y1 - crop.y0) * K), anchor: toSprite(anchor, crop) };
    mergeMeta(join(outDir, "meta.json"), { ears: { se } });
    console.log(char, JSON.stringify(se));
  }
}

const VIEWS = ["se", "ne", "lie-face", "lie-back"];
/** 방향마다 기준점 레이어: 서 있는 모습은 head_anchor_stand…(없으면 head_anchor_1 처럼 sleep 아닌 것), 누운 모습은 head_anchor_sleep… */
const ANCHORS = {
  se: [/^head_anchor_stand/, /^head_anchor(?!_sleep)/],
  ne: [/^head_anchor_stand/, /^head_anchor(?!_sleep)/],
  "lie-face": [/^head_anchor_sleep/],
  "lie-back": [/^head_anchor_sleep/],
};

/** 쓰는 것(모자·망토): 그린 색 그대로, 방향마다 한 장과 기준점. noInk 면 검은 선(과 그 가장자리 1px)을 비운다. */
function wear(file, folder, pairs, noInk) {
  const { W, H, canvas } = open(file);
  const outDir = join("public", folder);
  mkdirSync(outDir, { recursive: true });
  const meta = {};
  for (const [view, layer] of pairs) {
    if (!VIEWS.includes(view)) throw new Error(`모르는 방향이에요: ${view}`);
    const rgba = canvas(layer);
    if (noInk) {
      const edge = dilate(inkOf(rgba, W * H), W, H, 1);
      for (let i = 0; i < W * H; i++) if (edge[i]) rgba[i * 4 + 3] = 0;
    }
    const b = bbox(rgba, W, H);
    const pad = 4;
    const crop = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
    writeFileSync(join(outDir, `${view}.png`), PNG.sync.write(shrink(rgba, W, crop, K)));
    let point = null;
    for (const re of ANCHORS[view]) {
      try {
        point = anchorOf(canvas(re), W, H);
        break;
      } catch {
        // 다음 이름으로
      }
    }
    if (!point) throw new Error(`${view} 의 기준점 레이어가 없어요`);
    meta[view] = { w: Math.round((crop.x1 - crop.x0) * K), h: Math.round((crop.y1 - crop.y0) * K), anchor: toSprite(point, crop) };
  }
  writeFileSync(join(outDir, "meta.json"), JSON.stringify(meta, null, 2));
  console.log(folder, JSON.stringify(meta));
}

const [mode, file, folder, ...rest] = process.argv.slice(2);
const pairs = rest.filter((r) => !r.startsWith("--")).map((r) => [r.slice(0, r.indexOf("=")), r.slice(r.indexOf("=") + 1)]);
if (mode === "lie" && file) lie(file);
else if (mode === "ears" && file) ears(file);
else if (mode === "wear" && file && folder && pairs.length) wear(file, folder, pairs, rest.includes("--no-ink"));
else {
  console.error("node scripts/char-poses.mjs lie <누워용.psd>\nnode scripts/char-poses.mjs ears <모자위귀.psd>\nnode scripts/char-poses.mjs wear <그림.psd> <폴더> [--no-ink] <방향>=<레이어> …");
  process.exit(1);
}
