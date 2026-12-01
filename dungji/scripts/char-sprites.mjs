// PSD 의 캐릭터 그림을 둥지 사람 그림(스프라이트)으로 만든다: 방향마다 옷장의 후드 색으로 칠한 그림, 눈(뜬 눈·감은 눈), 기준점.
//   node --experimental-strip-types scripts/char-sprites.mjs <캐릭터.psd> <출력 폴더> [5시 레이어] [뒷모습 레이어]
//   고양이: … 고양이.psd public/chars/cat          ("…5시", "…1시" 를 찾는다)
//   곰:     … 곰토끼.psd public/chars/bear 곰5 곰2
//   토끼:   … 곰토끼.psd public/chars/rabbit 토끼5 토끼2
// 쓰는 레이어: 5시(오른쪽 아래를 봄), 뒷모습(오른쪽 위), "눈"(5시 얼굴의 뜬 눈·감은 눈). 7시·11시는 화면이 좌우로 뒤집어 쓴다.
// 방을 작게 볼 때도 보이게 선을 두껍게 하고(선과 색은 색으로 가른다), 모든 캐릭터를 같은 비율 K 로 뽑는다(기본은 PSD 그대로).
// 로그인 화면(현관)의 큰 그림은 같은 그림을 600px 로, 서 있는 둘의 색만 뽑는다:
//   SIZE=600 ONLY=color_palesky  … 곰토끼.psd public/entry/bear 곰5 곰2
//   SIZE=600 ONLY=color_palepink … 곰토끼.psd public/entry/rabbit 토끼5 토끼2
// 걷기(앞모습): WALK=<걷기.psd> 를 주면 그 PSD 의 프레임 애니메이션에서 프레임마다 켜진 레이어만 보고 걷는 그림을 더 뽑는다
//   (se-walk1-<색>.png …, meta.json 의 se.walk). 걷기 PSD 는 한 캐릭터(고양이)로 그려져 있어, 다른 캐릭터는 걷는 그림의 몸·다리에
//   그 캐릭터의 머리를 얹는다.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { initializeCanvas, readPsd } from "ag-psd";
import { PNG } from "pngjs";
import { COLORS, OUTFIT_FILLS } from "../shared/look.ts";

const [file, outDir = "public/chars/cat", seName, neName] = process.argv.slice(2);
if (!file) {
  console.error("node scripts/char-sprites.mjs <캐릭터.psd> <출력 폴더> [5시 레이어] [뒷모습 레이어]");
  process.exit(1);
}
/** PSD 1px → 그림 K px. 캐릭터들은 같은 몸(1000px 캔버스, 바닥 같은 줄)에 머리·귀만 달리 그려져 있어, 모두 한 비율로
 *  줄여야 몸 크기가 같다(토끼는 귀만큼 크고 곰은 작다). 고양이 5시(테두리 여유 포함 881px)가 SIZE px 이 되는 비율.
 *  기본은 줄이지 않는다(SIZE 881 = K 1): 방을 400% 까지 크게 봐도 그린 그대로 선명하다. */
const K = Number(process.env.SIZE ?? 881) / 881;
/** 뽑을 색(쉼표로 여럿). 비우면 옷장의 모든 색. */
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
/** 걷기 PSD(프레임 애니메이션). 비우면 걷는 그림을 뽑지 않는다. */
const WALK = process.env.WALK;
/** 머리 아래 끝(PSD px): 캐릭터마다 다른 머리·귀는 이 줄 위에 있다. 그 아래(몸·다리)는 걷기 그림을 그대로 쓴다. */
const HEAD_BOTTOM = 700;
/** 선을 두껍게 하는 반지름(원본 px) */
const THICK = 2;
/** 선 색: 몸 색을 LINE 만큼 어둡게(물건 테두리처럼 제 색의 어두운 색, 어느 색이든 같은 비율). 눈은 짙은 갈색. */
const LINE = Number(process.env.LINE ?? 0.35);
const EYE = [0x3a, 0x2e, 0x2a];
const darken = (rgb, k) => rgb.map((v) => Math.round(v * (1 - k)));

initializeCanvas(
  () => {
    throw new Error("캔버스는 쓰지 않는다");
  },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
);
const psd = readPsd(readFileSync(file), { useImageData: true });
const W = psd.width;
const layers = psd.children ?? [];
const pick = (test) => layers.find((l) => test(l.name ?? ""));
const se = pick(seName ? (n) => n === seName : (n) => /5시/.test(n));
const ne = pick(neName ? (n) => n === neName : (n) => /1시/.test(n));
const eyes = layers.filter((l) => l.name === "눈");
/** 기준점(head_anchor 점): 모자 그림의 기준점을 여기에 겹친다(scripts/char-poses.mjs) */
const anchorLayer = pick((n) => /^head_anchor/.test(n));
if (!se || !ne) throw new Error("5시·뒷모습 그림 레이어를 찾지 못했어요");

const alpha = (l, i) => l.imageData.data[i * 4 + 3];
const isInk = (l, i) => {
  const d = l.imageData.data;
  return d[i * 4 + 3] > 40 && d[i * 4] < 90 && d[i * 4 + 1] < 90 && d[i * 4 + 2] < 90;
};
/** 그린 사람이 따로 칠한 붉은 기 도는 색(발바닥 분홍): 몸 색으로 덮지 않고 그대로 둔다. 바탕(하늘색)과 선은 붉은 기가 없다. */
const isDetail = (l, i) => {
  const d = l.imageData.data;
  return d[i * 4 + 3] > 0 && d[i * 4] > d[i * 4 + 2] + 24;
};

/** 레이어 그림의 그려진 범위 */
function bbox(l) {
  let x0 = W, y0 = W, x1 = 0, y1 = 0;
  for (let y = 0; y < l.imageData.height; y++)
    for (let x = 0; x < l.imageData.width; x++)
      if (alpha(l, y * l.imageData.width + x) > 20) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  return { x0, y0, x1, y1 };
}

/** 원 모양으로 넓힌 마스크(선을 두껍게) */
function dilate(mask, w, h, r) {
  const out = new Uint8Array(mask.length);
  const offs = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) offs.push([dx, dy]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      for (const [dx, dy] of offs) {
        const X = x + dx;
        const Y = y + dy;
        if (X >= 0 && Y >= 0 && X < w && Y < h) out[Y * w + X] = 1;
      }
    }
  return out;
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** 원본 크기의 RGBA 를 crop 해 넓이 배율 k 로 줄인다(넓이 평균, 투명도 곱해 섞기) */
function shrink(rgba, w, crop, k) {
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
          const i = (sy * w + sx) * 4;
          const al = rgba[i + 3] / 255;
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

const thickOf = new Map();
/** 몸 그림 하나를 색마다: 몸(선이 아닌 곳)은 그 색, 두껍게 한 선은 그 색을 어둡게 한 색, 따로 칠한 색(isDetail)은 그대로 */
function body(l, color) {
  const n = W * W;
  let thick = thickOf.get(l);
  if (!thick) {
    const ink = new Uint8Array(n);
    for (let i = 0; i < n; i++) ink[i] = isInk(l, i) ? 1 : 0;
    thick = dilate(ink, W, W, THICK);
    thickOf.set(l, thick);
  }
  const rgba = new Uint8ClampedArray(n * 4);
  const c = hex(color);
  const ink = darken(c, LINE);
  for (let i = 0; i < n; i++) {
    const a = alpha(l, i);
    if (thick[i]) {
      rgba.set([...ink, 255], i * 4);
    } else if (isDetail(l, i)) {
      rgba.set(l.imageData.data.subarray(i * 4, i * 4 + 4), i * 4);
    } else if (a > 0) {
      rgba.set([...c, a], i * 4);
    }
  }
  return rgba;
}

/** 눈 레이어: 잉크로, 조금 두껍게 */
function eyesOf(l) {
  const n = W * W;
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) ink[i] = alpha(l, i) > 60 ? 1 : 0;
  const thick = dilate(ink, W, W, 1);
  const rgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) if (thick[i]) rgba.set([...EYE, 255], i * 4);
  return rgba;
}

// ── 옷(상황복·시즌 옷·짝 옷): 몸 부분만 칠한 덧그림. 원래 그림(후드 색) 위에 겹쳐 쓴다. ──

/**
 * 옷이 덮는 몸의 윗줄(열마다 y): 600~770 사이에서 실루엣 가장자리가 아닌 안쪽 선(앞모습의 턱·팔 선)의 가장 아래.
 * 안쪽 선이 없는 열은 이웃 열에서 잇고, 한 열도 없으면(뒷모습) 실루엣이 가장 좁은 줄. 부드럽게 고른다.
 */
function collarLine(l, thick) {
  const [lo, hi] = [600, 770];
  const edges = [];
  for (let y = 0; y < W; y++) {
    let x0 = -1, x1 = -1;
    for (let x = 0; x < W; x++) if (alpha(l, y * W + x) > 20) { if (x0 < 0) x0 = x; x1 = x; }
    edges.push([x0, x1]);
  }
  const cut = new Array(W).fill(null);
  for (let x = 0; x < W; x++)
    for (let y = hi; y >= lo; y--) {
      const [e0, e1] = edges[y];
      if (e0 < 0 || x - e0 < 28 || e1 - x < 28) continue;
      if (thick[y * W + x]) {
        cut[x] = y;
        break;
      }
    }
  const known = cut.map((v, x) => [x, v]).filter(([, v]) => v !== null);
  if (!known.length) {
    let best = lo, width = Infinity;
    for (let y = lo; y <= hi; y++) {
      const [e0, e1] = edges[y];
      if (e0 >= 0 && e1 - e0 < width) [best, width] = [y, e1 - e0];
    }
    return new Array(W).fill(best);
  }
  for (let x = 0; x < W; x++) {
    if (cut[x] !== null) continue;
    const left = known.filter(([k]) => k < x).at(-1);
    const right = known.find(([k]) => k > x);
    cut[x] = left && right ? left[1] + ((right[1] - left[1]) * (x - left[0])) / (right[0] - left[0]) : (left ?? right)[1];
  }
  return cut.map((_, x) => {
    let sum = 0, n = 0;
    for (let k = Math.max(0, x - 15); k <= Math.min(W - 1, x + 15); k++) [sum, n] = [sum + cut[k], n + 1];
    return sum / n;
  });
}

const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** 무늬: 캔버스 좌표(1000px)로. 몸이 모든 캐릭터에 같아 무늬 자리도 같다. 바탕이면 false, 무늬 색이면 true */
function patternAt(kind, x, y, cx, bottom) {
  switch (kind) {
    case "stripe":
      return y % 46 < 16;
    case "dots": {
      const gx = ((x + 1000) % 72) - 36;
      const gy = ((y + (Math.floor(x / 72) % 2) * 36) % 72) - 36;
      return gx * gx + gy * gy < 13 * 13;
    }
    case "star": {
      const row = Math.floor(y / 84);
      const gx = ((x + (row % 2) * 42 + 1000) % 84) - 42;
      const gy = (y % 84) - 42;
      return Math.sqrt(Math.abs(gx)) + Math.sqrt(Math.abs(gy)) < Math.sqrt(15);
    }
    case "trim":
      return y > bottom - 70 || Math.abs(y - (bottom - 290)) < 22;
    case "band":
      return Math.abs(y - (bottom - 230)) < 18 || Math.abs(y - (bottom - 150)) < 18;
    case "knit":
      return Math.abs(((y % 60) - 30) - Math.abs(((x % 40) - 20)) * 0.8) < 5 || (y % 60 < 4);
    case "zigzag":
      return Math.abs(y - (bottom - 190) - 22 * Math.sin(x / 26)) < 9;
    case "gloss": {
      const d = x - cx + (y - (bottom - 180)) * 0.45;
      return d > -150 && d < -105;
    }
    case "heart":
    case "heart-l":
    case "heart-r": {
      const big = kind !== "heart";
      const s = big ? 95 : 26;
      const hx = big ? cx : ((x + 1000) % 96) - 48;
      const hy = big ? bottom - 165 : (y % 96) - 48;
      const u = big ? (x - hx) / s : hx / s;
      const v = big ? -(y - hy) / s : -hy / s;
      const inside = (u * u + v * v - 1) ** 3 - u * u * v * v * v < 0;
      if (!inside) return false;
      if (kind === "heart-l") return x < cx;
      if (kind === "heart-r") return x >= cx;
      return true;
    }
    default:
      return false;
  }
}

/** 옷 한 벌의 덧그림: 윗줄 아래의 칠한 곳은 옷 바탕과 무늬, 그 아래의 선은 옷 색을 LINE 만큼 어둡게.
 *  무늬 자리는 b(그림의 범위)를 따른다: 걷는 그림은 서 있는 그림의 범위를 넘겨 받아 무늬가 걸음마다 튀지 않게 한다. */
const collars = new Map();
function outfitOf(l, fill, b = bbox(l)) {
  const n = W * W;
  const thick = thickOf.get(l);
  if (!collars.has(l)) collars.set(l, collarLine(l, thick));
  const cut = collars.get(l);
  const base = hexRgb(fill.base);
  const accent = fill.accent ? hexRgb(fill.accent) : base;
  const ink = darken(base, LINE);
  const cx = (b.x0 + b.x1) / 2;
  const rgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const y = Math.floor(i / W);
    const x = i % W;
    const a = alpha(l, i);
    if (!a) continue;
    if (thick[i]) {
      if (y >= cut[x] - 7) rgba.set([...ink, 255], i * 4);
    } else if (isDetail(l, i)) continue;
    else if (y > cut[x]) rgba.set([...(fill.pattern && patternAt(fill.pattern, x, y, cx, b.y1) ? accent : base), a], i * 4);
  }
  return rgba;
}

// ── 걷기: 프레임 애니메이션 ──

/** 레이어를 캔버스 크기의 레이어로(레이어의 자리를 반영). 걷기 PSD 의 레이어도 캐릭터 레이어처럼 다룬다. */
function fullLayer(l) {
  const { width: w, height: h, data } = l.imageData;
  if (w === W && h === W && !l.left && !l.top) return l;
  const out = new Uint8ClampedArray(W * W * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const X = x + (l.left ?? 0);
      const Y = y + (l.top ?? 0);
      if (X >= 0 && Y >= 0 && X < W && Y < W) out.set(data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (Y * W + X) * 4);
    }
  return { name: l.name, imageData: { width: W, height: W, data: out } };
}

/** 활성 애니메이션의 프레임마다 켜진 레이어. 그 프레임에 켜고 끈 값이 없는 레이어는 문서의 보이기를 따른다. */
function framesOf(doc) {
  const anim = doc.imageResources?.animations;
  if (!anim?.animations?.length) throw new Error("걷기 PSD 에 프레임 애니메이션이 없어요");
  const active = anim.animations.find((a) => a.id === anim.activeAnimation) ?? anim.animations[0];
  const all = [];
  (function walk(ls) {
    for (const l of ls ?? []) {
      if (l.children) walk(l.children);
      else if (l.imageData) all.push(l);
    }
  })(doc.children);
  return active.frames.map((id) => ({
    ms: Math.round((anim.frames.find((f) => f.id === id)?.delay ?? 0.2) * 1000),
    layers: all.filter((l) => l.animationFrames?.find((f) => f.frames.includes(id))?.enable ?? !l.hidden),
  }));
}

/** 프레임의 켜진 레이어 가운데: 모자(stand…), 눈(눈…), 기준점, 배경을 뺀 하나가 몸 */
const ROLE = { hat: /^stand/, eyes: /^눈/, anchor: /^head_anchor/, back: /^배경$/ };
const partOf = (frame, role) => frame.layers.find((l) => ROLE[role].test(l.name ?? ""));
function bodyOf(frame) {
  const bodies = frame.layers.filter((l) => !Object.values(ROLE).some((re) => re.test(l.name ?? "")));
  if (bodies.length !== 1) throw new Error(`프레임마다 몸 레이어가 하나여야 해요: ${bodies.map((l) => l.name).join(", ")}`);
  return bodies[0];
}

/** 두 레이어의 그 화소가 같은 그림인가(그려진 곳·선) */
const sameAt = (a, b, i) => (alpha(a, i) > 40) === (alpha(b, i) > 40) && isInk(a, i) === isInk(b, i);

/** 머리가 내려간 만큼: 기준 그림을 dy 내렸을 때 걷는 그림과 rows 줄들이 가장 잘 겹치는 dy */
function headDrop(ref, step, rows) {
  let best = { dy: 0, bad: Infinity };
  for (let dy = 0; dy <= 30; dy++) {
    let bad = 0;
    for (const y of rows)
      for (let x = 0; x < W; x++) if ((alpha(step, y * W + x) > 40) !== (y - dy >= 0 && alpha(ref, (y - dy) * W + x) > 40)) bad++;
    if (bad < best.bad) best = { dy, bad };
  }
  return best.dy;
}

/**
 * 다른 캐릭터의 걷는 그림: 걷는 그림(기준 캐릭터)의 몸·다리에 그 캐릭터의 머리를 얹는다. 캐릭터가 기준 그림과 다른 가장 아래 줄
 * (머리 안)의 바로 밑을 이음새로, 그 위는 캐릭터의 서 있는 그림을 걷는 그림의 머리가 내려간 만큼 내려 쓰고, 아래는 걷는 그림 그대로.
 */
function transplant(char, ref, step) {
  let seam = 0;
  for (let y = 0; y < HEAD_BOTTOM; y++) for (let x = 0; x < W; x++) if (!sameAt(char, ref, y * W + x)) seam = y + 1;
  const near = [];
  for (let y = Math.max(0, seam - 20); y < seam + 20; y++) near.push(y);
  const dy = headDrop(ref, step, near);
  const C = char.imageData.data;
  const S = step.imageData.data;
  const out = new Uint8ClampedArray(W * W * 4);
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      if (y >= seam + dy) out.set(S.subarray(o, o + 4), o);
      else if (y - dy >= 0) out.set(C.subarray(o - dy * W * 4, o - dy * W * 4 + 4), o);
    }
  console.error(`  ${char.name}: 이음새 ${seam}줄, 머리 ${dy}px 내림`);
  return { name: `${char.name} ${step.name}`, imageData: { width: W, height: W, data: out } };
}

/** 그림의 세로 가운데(PSD px) */
const midY = (l) => {
  const b = bbox(l);
  return (b.y0 + b.y1) / 2 + (l.top ?? 0);
};

/**
 * 이 캐릭터의 앞모습(seLayer) 걷기 프레임: 프레임마다 쓰는 몸(서 있는 프레임이면 null)과, 첫 프레임보다 모자·눈이 내려간 만큼(PSD px).
 * 첫 프레임의 몸이 서 있는 그림이다. 걷기 PSD 의 서 있는 그림과 같은 캐릭터면 걷는 그림을 그대로 쓴다.
 */
function walkFrames(seLayer) {
  const doc = readPsd(readFileSync(WALK), { useImageData: true });
  const frames = framesOf(doc);
  const ref = fullLayer(bodyOf(frames[0]));
  const hat0 = partOf(frames[0], "hat");
  const eyes0 = partOf(frames[0], "eyes");
  let same = true;
  for (let i = 0; i < W * W && same; i++) if (!sameAt(seLayer, ref, i)) same = false;
  const steps = new Map();
  return frames.map((f) => {
    const body = bodyOf(f);
    const hat = partOf(f, "hat");
    const eye = partOf(f, "eyes");
    const head = hat0 && hat ? midY(hat) - midY(hat0) : 0;
    const eyes = eyes0 && eye ? midY(eye) - midY(eyes0) : 0;
    if (fullLayer(body).imageData.data.every((v, i) => v === ref.imageData.data[i])) return { ms: f.ms, img: null, head, eyes };
    if (!steps.has(body)) {
      const step = fullLayer(body);
      steps.set(body, { img: `walk${steps.size + 1}`, layer: same ? step : transplant(seLayer, ref, step) });
    }
    return { ms: f.ms, ...steps.get(body), head, eyes };
  });
}

mkdirSync(outDir, { recursive: true });
const meta = {};
for (const [dir, layer] of [
  ["se", se],
  ["ne", ne],
]) {
  const b = bbox(layer);
  const pad = THICK + 4;
  const crop = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
  const k = K;
  for (const [key, col] of Object.entries(COLORS)) {
    if (ONLY && !ONLY.has(key)) continue;
    const png = shrink(body(layer, col.base), W, crop, k);
    writeFileSync(join(outDir, `${dir}-${key}.png`), PNG.sync.write(png));
  }
  for (const [key, fill] of Object.entries(OUTFIT_FILLS)) {
    writeFileSync(join(outDir, `${dir}-${key}.png`), PNG.sync.write(shrink(outfitOf(layer, fill), W, crop, k)));
  }
  // 발: 그림 맨 아래의 가운데, 기준점: 모자를 겹치는 점
  meta[dir] = {
    w: Math.round((crop.x1 - crop.x0) * k),
    h: Math.round((crop.y1 - crop.y0) * k),
    feet: [Math.round(((b.x0 + b.x1) / 2 - crop.x0) * k), Math.round((b.y1 - 8 - crop.y0) * k)],
  };
  if (anchorLayer) {
    const a = bbox(anchorLayer);
    const ax = (a.x0 + a.x1) / 2 + (anchorLayer.left ?? 0);
    const ay = (a.y0 + a.y1) / 2 + (anchorLayer.top ?? 0);
    meta[dir].anchor = [Math.round((ax - crop.x0) * k), Math.round((ay - crop.y0) * k)];
  }
  if (dir === "se" && WALK) {
    // 걷는 그림: 서 있는 그림과 같은 자리·크기(crop)로, 옷장의 색과 옷 덧그림까지. 화면은 프레임마다 그림을 바꾸고 모자·눈을 내린다.
    const frames = walkFrames(layer);
    const done = new Set();
    for (const f of frames) {
      if (!f.layer || done.has(f.img)) continue;
      done.add(f.img);
      for (const [key, col] of Object.entries(COLORS)) {
        if (ONLY && !ONLY.has(key)) continue;
        writeFileSync(join(outDir, `se-${f.img}-${key}.png`), PNG.sync.write(shrink(body(f.layer, col.base), W, crop, k)));
      }
      for (const [key, fill] of Object.entries(OUTFIT_FILLS)) writeFileSync(join(outDir, `se-${f.img}-${key}.png`), PNG.sync.write(shrink(outfitOf(f.layer, fill, b), W, crop, k)));
    }
    meta.se.walk = frames.map((f) => ({ img: f.img ? `se-${f.img}` : "se", ms: f.ms, head: Math.round(f.head * k), eyes: Math.round(f.eyes * k) }));
  }
  if (dir === "se") {
    // 눈: 점(뜬 눈)과 곡선(감은 눈)을 화소 수로 가른다(곡선이 가늘다)
    const byInk = eyes.map((l) => ({ l, n: [...Array(W * W).keys()].reduce((s, i) => s + (alpha(l, i) > 60 ? 1 : 0), 0) }));
    const front = byInk.filter(({ l }) => bbox(l).x0 > (b.x0 + b.x1) / 2 - 80); // 5시 얼굴 자리의 눈
    front.sort((a, b2) => b2.n - a.n);
    const [open, closed] = front;
    if (open) writeFileSync(join(outDir, "se-eyes-open.png"), PNG.sync.write(shrink(eyesOf(open.l), W, crop, k)));
    if (closed) writeFileSync(join(outDir, "se-eyes-closed.png"), PNG.sync.write(shrink(eyesOf(closed.l), W, crop, k)));
  }
}
// meta.json 에는 누운 모습(char-poses.mjs 의 lie)도 있어 서 있는 모습만 바꿔 쓴다
const metaPath = join(outDir, "meta.json");
const old = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, "utf8")) : {};
writeFileSync(metaPath, JSON.stringify({ ...old, ...meta }, null, 2));
console.log(JSON.stringify(meta));
