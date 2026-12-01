// 손으로 그린 가구 PSD 를 방 그림으로 뽑는다(src/room/drawn.tsx 가 쓴다).
//   node scripts/furniture-art.mjs <가구.psd> <물건 key> [그림 폴더=public/furniture/<key>] [자료 파일=src/room/furniture/<key>.ts]
//   기본 침대: node scripts/furniture-art.mjs ~/yunsuk/psd/basic_double_bed.psd bed_wood
//   새 가구는 뽑은 뒤 src/room/drawn.tsx 의 ART 에 한 줄 더한다. PSD 원본은 public 에 두지 않는다(그대로 공개된다).
//
// PSD 는 캐릭터 그림과 같은 비율(PSD 1px = 캐릭터 그림 1px)로 그린다. 그래서 침대에 누운 사람의 크기가 그린 그대로다.
// 레이어(그룹 bed_front·bed_back 안의 이름 끝):
//   bed_front: 앞모습. 머리판이 왼쪽 위(왼쪽 벽 쪽), 오른쪽 아래를 본다(방의 돌림 1). 돌림 0 은 화면이 좌우로 뒤집어 쓴다.
//   bed_back:  뒷모습. 머리판이 오른쪽 아래, 왼쪽 위를 본다(돌림 3). 돌림 2 는 뒤집어 쓴다.
//   _under     빈 침대 전체(아무도 없을 때 이것만 그린다)
//   _over_r    오른쪽 위(먼 쪽) 자리에 누운 사람을 덮는 이불: 그 사람 위에 그린다
//   _over_l    왼쪽 아래(가까운 쪽) 자리의 이불
//   _over      두 사람 다음에 그리는 조각(뒷모습의 머리판 앞쪽). 그 가로 범위의 머리판 전체로 넓혀 뽑는다(widen).
//   character_r·character_l  자리를 맞추려고 넣어 둔 누운 곰(그림으로 뽑지 않는다)
// 사용자가 칠한 테두리(나무·천·이불의 조금 어두운 선)는 OUTLINE 만큼 어둡게 뽑는다(scripts/outline.mjs).
// 나오는 것: 그림 폴더의 <view>-under.webp·<view>-r.webp·<view>-l.webp·back-top.webp(cwebp 무손실, brew install webp)와
//   자료 파일(PSD 좌표의 그림 상자, 바닥 마름모의 위 꼭짓점과 넓이, 누운 사람의 머리 가운데와 각도, 누르는 윤곽 outline).
// 누운 곰 레이어에 public/chars/bear 의 누운 그림(뒤집은 것)을 돌려 겹쳐 보며 가장 잘 맞는 머리 가운데와 각도를 찾는다.
// 방은 그 자리에 그 각도로 사람을 눕히고(곰·토끼·고양이는 몸이 같아 머리 가운데를 맞추면 된다) 그 위에 이불을 그린다.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { initializeCanvas, readPsd } from "ag-psd";
import { PNG } from "pngjs";
import { darkenOutlines, thickenOutlines } from "./outline.mjs";

const [file, key, outArg, dataArg] = process.argv.slice(2);
if (!file || !key) {
  console.error("node scripts/furniture-art.mjs <가구.psd> <물건 key> [그림 폴더] [자료 파일]");
  process.exit(1);
}
const OUT = outArg ?? join("public/furniture", key);
const DATA = dataArg ?? join("src/room/furniture", `${key}.ts`);
/** 그림 1px 의 방 화면 길이(src/life/sprite.tsx 의 S)와 한 칸의 화면 가로 반폭(28) */
const S = 38 / 881;
const HALF = 28;
/** 겹쳐 볼 누운 그림(곰, 연하늘) */
const REF = "public/chars/bear";

initializeCanvas(
  () => {
    throw new Error("캔버스는 쓰지 않는다");
  },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
);
const psd = readPsd(readFileSync(file), { useImageData: true });

/** 레이어 → 그림(불투명 범위로 자른 RGBA)과 PSD 좌표의 상자 */
const cut = (l) => crop(l.imageData, l.left, l.top);

/** RGBA 그림(PSD 좌표 left, top 에 놓인)을 불투명 범위로 자른다 */
function crop({ width: w, height: h, data }, left, top) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const png = new PNG({ width: cw, height: ch });
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++) {
      const s = ((y + y0) * w + x + x0) * 4, d = (y * cw + x) * 4;
      for (let c = 0; c < 4; c++) png.data[d + c] = data[s + c];
    }
  return { png, box: [left + x0, top + y0, cw, ch] };
}

/**
 * 앞 조각 넓히기: 사용자가 그린 앞 조각(뒷모습의 머리판 일부)은 그림 속 곰에 맞춰 그려져, 모자 방울·토끼 귀처럼 더 나온 것을
 * 덮지 못한다. 앞 조각이 걸친 가로 범위에서 빈 침대 그림의 줄마다 바닥부터 앞 조각과 같은 색으로 이어진 화소(머리판 전체)를
 * 앞 조각 아래에 보탠다. 뒷모습에서 머리판 앞에는 아무것도 없어, 머리판 전체를 누운 사람 위에 다시 그려도 된다.
 */
function widen(under, top) {
  const tone = (d, i) => `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`;
  const tones = new Set();
  for (let i = 0; i < top.png.data.length; i += 4) if (top.png.data[i + 3] > 200) tones.add(tone(top.png.data, i));
  const U = under.png;
  const [ux, uy] = under.box;
  const x0 = top.box[0];
  const y0 = Math.min(uy, top.box[1]);
  const W = Math.max(ux + U.width, top.box[0] + top.png.width) - x0;
  const H = Math.max(uy + U.height, top.box[1] + top.png.height) - y0;
  const data = Buffer.alloc(W * H * 4);
  for (let x = Math.max(x0, ux); x < ux + U.width; x++) {
    const cx = x - ux;
    let y = U.height - 1;
    while (y >= 0 && U.data[(y * U.width + cx) * 4 + 3] <= 100) y--;
    for (; y >= 0; y--) {
      const i = (y * U.width + cx) * 4;
      if (U.data[i + 3] <= 100 || !tones.has(tone(U.data, i))) break;
      U.data.copy(data, ((y + uy - y0) * W + x - x0) * 4, i, i + 4);
    }
  }
  // 사용자가 그린 앞 조각을 그 위에(알파 합성)
  const T = top.png;
  for (let y = 0; y < T.height; y++)
    for (let x = 0; x < T.width; x++) {
      const i = (y * T.width + x) * 4;
      const a = T.data[i + 3] / 255;
      if (!a) continue;
      const o = ((y + top.box[1] - y0) * W + x + top.box[0] - x0) * 4;
      const b = data[o + 3] / 255;
      const out = a + b * (1 - a);
      for (let c = 0; c < 3; c++) data[o + c] = Math.round((T.data[i + c] * a + data[o + c] * b * (1 - a)) / out);
      data[o + 3] = Math.round(out * 255);
    }
  return crop({ width: W, height: H, data }, x0, y0);
}

/** 그림들의 불투명(알파 ≥ 128) 화소를 PSD 좌표 칸으로 */
function mask(parts) {
  const W = psd.width, H = psd.height, m = new Uint8Array(W * H);
  for (const { png, box } of parts)
    for (let y = 0; y < png.height; y++)
      for (let x = 0; x < png.width; x++) if (png.data[(y * png.width + x) * 4 + 3] >= 128) m[(y + box[1]) * W + x + box[0]] = 1;
  return m;
}

/**
 * 바닥 마름모: 가장 왼쪽·오른쪽 화소와 가장 아래 줄(다리 끝)로 2:1 마름모를 세워 위 꼭짓점과 넓이(칸)를 낸다.
 * 앞·뒷모습 모두 가로(L→아래 꼭짓점)가 침대 깊이, (아래 꼭짓점→R)가 침대 너비다(돌림 1·3).
 */
function floor(m) {
  const W = psd.width, H = psd.height;
  let left = W, right = -1, bottom = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (m[y * W + x]) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y > bottom) bottom = y;
      }
  let sx = 0, n = 0;
  for (let x = 0; x < W; x++) if (m[bottom * W + x]) (sx += x), n++;
  const bx = sx / n;
  const origin = [left + right - bx, bottom - (right - left) / 2];
  const tile = HALF / S;
  return { origin: origin.map((v) => Math.round(v * 10) / 10), w: (right - bx) / tile, d: (bx - left) / tile };
}

/**
 * 누르는 윤곽: 줄마다 그림의 왼쪽 끝과 오른쪽 끝을 이은 다각형(왼쪽 끝을 위에서 아래로, 오른쪽 끝을 아래에서 위로).
 * 볼록 껍질과 달리 이불 위·머리판 옆의 빈 자리는 들지 않아 뒤의 물건을 누르는 손가락을 가로채지 않는다. 4px 안쪽 굴곡은 줄인다.
 */
function outline(m) {
  const W = psd.width, H = psd.height, left = [], right = [];
  for (let y = 0; y < H; y += 2) {
    let a = -1, b = -1;
    for (let x = 0; x < W; x++) if (m[y * W + x]) (a < 0 && (a = x), (b = x));
    if (a >= 0) left.push([a, y]), right.push([b + 1, y]);
  }
  const dist = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    return Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / L;
  };
  // 더글러스-포이커
  const simplify = (pts) => {
    if (pts.length < 3) return pts;
    let k = 0, far = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const dd = dist(pts[i], pts[0], pts[pts.length - 1]);
      if (dd > far) (far = dd), (k = i);
    }
    if (far < 4) return [pts[0], pts[pts.length - 1]];
    return [...simplify(pts.slice(0, k + 1)).slice(0, -1), ...simplify(pts.slice(k))];
  };
  return [...simplify(left), ...simplify(right.reverse())];
}

/**
 * 누운 곰 레이어에 누운 그림(좌우로 뒤집은 것)을 돌려 겹쳐, 겹친 넓이가 가장 큰 머리 가운데(PSD 좌표)와 각도(도, 화면 시계 방향)를 찾는다.
 * 화면은 누운 그림을 translate(머리) rotate(각도) scale(-1, 1) translate(-그림의 머리) 로 놓는다(src/life/sprite.tsx).
 */
function fit(layer, side) {
  const ref = PNG.sync.read(readFileSync(join(REF, `lie-${side}-color_palesky.png`)));
  const head = JSON.parse(readFileSync(join(REF, "meta.json"), "utf8")).lie[side].head;
  const D = 2;
  const small = (data, w, h) => {
    const sw = Math.ceil(w / D), sh = Math.ceil(h / D), m = new Uint8Array(sw * sh);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) m[y * sw + x] = data[(y * D * w + x * D) * 4 + 3] > 128 ? 1 : 0;
    return { w: sw, h: sh, m };
  };
  const A = small(layer.imageData.data, layer.imageData.width, layer.imageData.height);
  const B = small(ref.data, ref.width, ref.height);
  const O = [layer.left, layer.top];
  let nA = 0, nB = 0;
  for (const v of A.m) nA += v;
  for (const v of B.m) nB += v;
  const score = (deg, hx, hy) => {
    const r = (-deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    let both = 0;
    for (let y = 0; y < A.h; y++)
      for (let x = 0; x < A.w; x++) {
        if (!A.m[y * A.w + x]) continue;
        const qx = O[0] + x * D - hx, qy = O[1] + y * D - hy;
        const px = -(qx * c - qy * s), py = qx * s + qy * c;
        const sx = Math.round((head[0] + px) / D), sy = Math.round((head[1] + py) / D);
        if (sx >= 0 && sy >= 0 && sx < B.w && sy < B.h && B.m[sy * B.w + sx]) both++;
      }
    return both / (nA + nB - both);
  };
  const centre = (M, o) => {
    let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) if (M.m[y * M.w + x]) (sx += x * D), (sy += y * D), n++;
    return [o[0] + sx / n, o[1] + sy / n];
  };
  const cA = centre(A, O), cB = centre(B, [0, 0]);
  let best = { s: -1, deg: 0, hx: 0, hy: 0 };
  for (let deg = -30; deg <= 30; deg++) {
    const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    const vx = -(cB[0] - head[0]), vy = cB[1] - head[1];
    const hx = cA[0] - (vx * c - vy * s), hy = cA[1] - (vx * s + vy * c);
    for (let dx = -12; dx <= 12; dx += 4)
      for (let dy = -12; dy <= 12; dy += 4) {
        const sc = score(deg, hx + dx, hy + dy);
        if (sc > best.s) best = { s: sc, deg, hx: hx + dx, hy: hy + dy };
      }
  }
  const coarse = best;
  for (let deg = coarse.deg - 1; deg <= coarse.deg + 1; deg += 0.25)
    for (let dx = -4; dx <= 4; dx++)
      for (let dy = -4; dy <= 4; dy++) {
        const sc = score(deg, coarse.hx + dx, coarse.hy + dy);
        if (sc > best.s) best = { s: sc, deg, hx: coarse.hx + dx, hy: coarse.hy + dy };
      }
  console.log(`  ${layer.name}: 누운 그림과 ${Math.round(best.s * 1000) / 10}% 겹침`);
  if (best.s < 0.9) console.warn(`  ${layer.name}: 덜 겹친다 - 자리가 어긋날 수 있다`);
  return { head: [Math.round(best.hx * 10) / 10, Math.round(best.hy * 10) / 10], rot: best.deg };
}

const groups = psd.children ?? [];
const group = (re) => groups.find((g) => g.children && re.test(g.name ?? ""));
const layerIn = (g, re) => (g.children ?? []).find((l) => re.test(l.name ?? ""));
const tmp = mkdtempSync(join(tmpdir(), "furniture-art-"));
mkdirSync(OUT, { recursive: true });
const views = {};
let size = null;
for (const [view, re, side] of [
  ["front", /front/, "face"],
  ["back", /back/, "back"],
]) {
  const g = group(re);
  if (!g) throw new Error(`그룹 ${re} 를 찾지 못했어요`);
  const need = (r) => {
    const l = layerIn(g, r);
    if (!l) throw new Error(`${g.name} 안에서 ${r} 레이어를 찾지 못했어요`);
    return l;
  };
  const parts = { under: cut(need(/_under$/)), r: cut(need(/_over_r$/)), l: cut(need(/_over_l$/)) };
  const topLayer = layerIn(g, /_over$/);
  if (topLayer) parts.top = widen(parts.under, cut(topLayer));
  const m = mask(Object.values(parts));
  const f = floor(mask([parts.under, ...(parts.top ? [parts.top] : [])]));
  const v = { origin: f.origin };
  for (const [name, p] of Object.entries(parts)) {
    // 사용자가 칠한 테두리를 OUTLINE 만큼 어둡게(앞 조각 넓히기는 원래 색으로 맞춘 뒤), LINE_WIDTH 배로 굵게
    darkenOutlines(p.png.data, p.png.width, p.png.height);
    thickenOutlines(p.png.data, p.png.width, p.png.height);
    const png = join(tmp, `${view}-${name}.png`);
    writeFileSync(png, PNG.sync.write(p.png));
    execFileSync("cwebp", ["-quiet", "-lossless", "-z", "9", png, "-o", join(OUT, `${view}-${name}.webp`)]);
    v[name] = p.box;
  }
  v.sleep = { r: fit(need(/character_r$/), side), l: fit(need(/character_l$/), side) };
  v.outline = outline(m);
  views[view] = v;
  console.log(`${view}: 바닥 위 꼭짓점 ${f.origin}, 너비 ${f.w.toFixed(3)}칸 · 깊이 ${f.d.toFixed(3)}칸, 머리 ${JSON.stringify(v.sleep)}, 윤곽 점 ${v.outline.length}개`);
  size = size ? [(size[0] + f.w) / 2, (size[1] + f.d) / 2] : [f.w, f.d];
}
rmSync(tmp, { recursive: true, force: true });

/** 자료를 TS 값으로: 숫자 배열은 한 줄, 점 목록은 한 줄에 여덟 점 */
function ts(v, indent = "") {
  const inner = indent + "  ";
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x === "number")) return `[${v.join(", ")}]`;
    const items = v.map((x) => ts(x, inner));
    const lines = [];
    for (let i = 0; i < items.length; i += 8) lines.push(inner + items.slice(i, i + 8).join(", ") + ",");
    return `[\n${lines.join("\n")}\n${indent}]`;
  }
  if (v && typeof v === "object") return `{\n${Object.entries(v).map(([k, x]) => `${inner}${k}: ${ts(x, inner)},`).join("\n")}\n${indent}}`;
  return JSON.stringify(v);
}
const art = { dir: `/${OUT.replace(/^public\//, "")}`, size: size.map((v) => Math.round(v * 1000) / 1000), ...views };
mkdirSync(dirname(DATA), { recursive: true });
writeFileSync(
  DATA,
  `// scripts/furniture-art.mjs 가 ${basename(file)} 에서 뽑은 자료다. 고칠 때는 PSD 를 고쳐 다시 뽑는다.
// 좌표는 PSD 화소, 뜻은 src/room/drawn.tsx 의 DrawnArt.

import type { DrawnArt } from "../drawn";

const art: DrawnArt = ${ts(art)};

export default art;
`,
);
console.log(DATA);
