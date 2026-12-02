// 손으로 그린 가구 PSD 를 방 그림으로 뽑는다(src/room/drawn.tsx 가 쓴다).
//   node scripts/furniture-art.mjs <가구.psd> <물건 key> [그림 폴더=public/furniture/<key>] [자료 파일=src/room/furniture/<key>.ts] [--group=<그룹 이름 앞>]
//     [--psd=<그룹을 고친 PSD>...]
//   blossome_가구.psd 의 가구: bed_wood(침대), bookshelf_low(책장, 그룹 bookcase_*), chair_wood(의자), desk(책상)
//   침대의 뒷모습은 blossome_bed.psd 에서 고쳤다: --psd=<blossome_bed.psd>(같은 이름의 그룹은 --psd 의 것을 쓴다, 뒤에 준 것이 먼저)
//   새 가구는 뽑은 뒤 src/room/drawn.tsx 의 ART 에 한 줄 더한다. PSD 원본은 public 에 두지 않는다(그대로 공개된다).
//
// PSD 는 캐릭터 그림과 같은 비율(PSD 1px = 캐릭터 그림 1px)로 그린다. 그래서 침대에 누운 사람·의자에 앉은 사람의 크기가 그린 그대로다.
// 그룹은 <앞>_front(앞모습)·<앞>_back(뒷모습)이다(앞은 --group= 이나 furniture.json 의 group, 없으면 물건 key 의 첫 마디: bed_wood → bed_front·bed_back).
// 앞모습은 방의 돌림 front(scripts/furniture.json, 없으면 1), 뒷모습은 그 반대(front + 2)이고, 나머지 두 돌림은 화면이 좌우로 뒤집어 쓴다.
//   돌림 1: 등(침대 머리판·의자 등받이)이 왼쪽 위(왼쪽 벽 쪽), 오른쪽 아래를 본다. 뒷모습(돌림 3)은 등이 오른쪽 아래, 왼쪽 위를 본다.
//   돌림 0: 등이 오른쪽 위(오른쪽 벽 쪽), 왼쪽 아래를 본다(책장). 뒷모습(돌림 2)은 등이 왼쪽 아래.
// 그룹 안의 조각은 레이어 하나이거나 칠·선 레이어를 담은 그룹이다(그룹이면 합친다, 숨김은 보지 않고 화면 전체를 덮는 도움 레이어는 빼되
// 클리핑 레이어는 바탕 모양 안에 겹친다). 아래 이름의 조각이 하나도 없는 그룹(책장·의자·책상)은 그룹 전체가 빈 가구 한 장이다. 조각 이름의 끝:
//   _under·under_base   빈 가구 전체(아무도 없을 때 이것만 그린다).
//   under_<무엇>(under_right)  누운 사람이 이불을 들춰 드러나는 곳(시트): 이불 조각과 가장 많이 겹치는 사람의 몫이라 그 사람이
//              누웠을 때만 그 사람 밑에 그린다(<앞>-under-r·under-l). 누운 사람이 없는 가구면 빈 가구 위에 합친다.
//   _over_r·over_right  오른쪽 위(먼 쪽) 자리에 누운 사람을 덮는 이불: 그 사람 위에 그린다
//   _over_l·over_left   왼쪽 아래(가까운 쪽) 자리의 이불. 이불 둘이 모두 over_left 면 위에 있는 것을 먼 쪽으로 본다.
//   _over      두 사람 다음에 그리는 조각(뒷모습의 머리판 앞쪽). 그 가로 범위의 머리판 전체로 넓혀 뽑는다(widen). 없으면 뒷모습의
//              빈 침대에서 머리판(바닥부터 나무색이 가장 길게 이어지는 세로줄들)을 떼어 쓴다(headboard).
//   character_r·character_l  자리를 맞추려고 넣어 둔 누운 곰(그림으로 뽑지 않는다). 없으면 scripts/furniture.json 의 sleep 을 쓴다
//              (bed_wood: blossome_가구.psd 의 3D 자리 예시 레이어에서 두 눈의 가운데·기울기에 누운 그림의 눈을 맞춘 값).
// 의자처럼 뒷모습에서 앉은 사람 앞에 등받이가 오는 가구는 furniture.json 의 back(등받이 깊이)으로 빈 가구에서 등받이를 떼어
// 사람 다음에 다시 그린다(backrest).
// 사용자가 칠한 테두리(나무·천·이불의 조금 어두운 선)는 그린 색 그대로 두고(가구는 어둡게 하지 않는다), furniture.json 의
// line(없으면 LINE_WIDTH) 배로 굵게 뽑는다(scripts/outline.mjs).
// 나오는 것: 그림 폴더의 <view>-under.webp(침대는 <view>-r.webp·<view>-l.webp 도)·back-top.webp(cwebp 무손실, brew install webp)와
//   자료 파일(PSD 좌표의 그림 상자, 바닥 마름모의 위 꼭짓점과 넓이, 앞모습의 돌림, 누운 사람의 머리 가운데와 각도, 누르는 윤곽 outline).
// 누운 곰 레이어에 public/chars/bear 의 누운 그림(뒤집은 것)을 돌려 겹쳐 보며 가장 잘 맞는 머리 가운데와 각도를 찾는다.
// 방은 그 자리에 그 각도로 사람을 눕히고(곰·토끼·고양이는 몸이 같아 머리 가운데를 맞추면 된다) 그 위에 이불을 그린다.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { initializeCanvas, readPsd } from "ag-psd";
import { PNG } from "pngjs";
import { LINE_WIDTH, thickenOutlines } from "./outline.mjs";

const args = process.argv.slice(2);
const [file, key, outArg, dataArg] = args.filter((a) => !a.startsWith("--"));
if (!file || !key) {
  console.error("node scripts/furniture-art.mjs <가구.psd> <물건 key> [그림 폴더] [자료 파일] [--group=<그룹 이름 앞>] [--psd=<그룹을 고친 PSD>...]");
  process.exit(1);
}
/**
 * 가구마다 정해 둔 것(scripts/furniture.json 의 <물건 key>):
 *   line    칠한 테두리를 굵게 하는 배율(면적, 없으면 LINE_WIDTH) - PSD 마다 그린 선의 굵기가 달라 캐릭터 선(그림 px 로 약 11px)과
 *           같은 굵기가 되게 고른다.
 *   group   PSD 그룹 이름의 앞(물건 key 의 첫 마디와 다를 때: bookshelf_low 는 bookcase).
 *   front   앞모습 그림이 방의 몇 번 돌림인가(0 또는 1, 없으면 1). 맨 위 설명의 돌림 0·1.
 *   center  그린 바닥을 물건 넓이의 가운데에 둔다(의자·책상). 없으면 등 쪽(모형 y = 0)에 붙인다(침대·책장: 벽에 닿게).
 *   back    뒷모습에서 앉은 사람 앞에 다시 그릴 등받이의 깊이(칸, 모형 y 가 0 ~ back 인 판).
 *   sleep   PSD 에 누운 곰이 없을 때의 누운 자리 { front|back: { r|l: { head: [PSD x, y], rot: 도 } } }.
 */
const CONF = (() => {
  const path = new URL("./furniture.json", import.meta.url);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8"))[key] ?? {}) : {};
})();
/** 앞모습 그림의 돌림(0·1). 뒷모습은 그 + 2. */
const TURN = CONF.front ?? 1;
if (TURN !== 0 && TURN !== 1) throw new Error(`furniture.json 의 ${key}.front 는 0 이나 1 이에요`);
const OUT = outArg ?? join("public/furniture", key);
const DATA = dataArg ?? join("src/room/furniture", `${key}.ts`);
/** 한 칸의 화면 가로 반폭(28)과 그림 1px 의 방 화면 길이(src/life/sprite.tsx 의 SPRITE_PX: 가구 격자 한 칸의 반폭 482px 가 28) */
const HALF = 28;
const S = HALF / 482;
/** 겹쳐 볼 누운 그림(곰, 연하늘) */
const REF = "public/chars/bear";

initializeCanvas(
  () => {
    throw new Error("캔버스는 쓰지 않는다");
  },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
);
const psd = readPsd(readFileSync(file), { useImageData: true });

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

/**
 * 뒷모습의 머리판 조각(앞 조각을 그리지 않은 PSD): 빈 침대 그림의 세로줄마다 바닥(다리)부터 위로 나무색(칠·선)이 이어지는 길이를 재,
 * 가장 긴 것의 반 넘게 이어지는 줄(머리판)만 그 나무색 화소를 떼어 낸다. 뒷모습에서 머리판은 누운 사람 앞에 있어 그 위에 다시 그린다.
 */
function headboard(under) {
  const U = under.png;
  const wood = (i) => U.data[i + 3] > 100 && U.data[i] > U.data[i + 1] + 15 && U.data[i + 1] >= U.data[i + 2];
  const runs = [];
  for (let x = 0; x < U.width; x++) {
    let y = U.height - 1;
    while (y >= 0 && U.data[(y * U.width + x) * 4 + 3] <= 100) y--;
    const bottom = y;
    while (y >= 0 && wood((y * U.width + x) * 4)) y--;
    runs.push([bottom, y + 1]);
  }
  const longest = Math.max(...runs.map(([b, t]) => b - t));
  const data = Buffer.alloc(U.width * U.height * 4);
  runs.forEach(([b, t], x) => {
    if (b - t < longest / 2) return;
    for (let y = t; y <= b; y++) U.data.copy(data, (y * U.width + x) * 4, (y * U.width + x) * 4, (y * U.width + x) * 4 + 4);
  });
  return crop({ width: U.width, height: U.height, data }, under.box[0], under.box[1]);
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
 * 앞모습이 돌림 1 이면(앞·뒷모습이 돌림 1·3) 가로(L→아래 꼭짓점)가 가구의 깊이, (아래 꼭짓점→R)가 너비이고, 돌림 0 이면(0·2) 그 반대다.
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
  const [a, b] = [(bx - left) / tile, (right - bx) / tile];
  return { origin: origin.map((v) => Math.round(v * 10) / 10), ...(TURN === 1 ? { w: b, d: a } : { w: a, d: b }) };
}

/**
 * 등받이 조각(의자의 뒷모습): 뒷모습에서 등받이(모형 y 가 0 ~ depth 칸인 등 쪽 판)는 앉은 사람 앞에 있어 그 사람 다음에 다시 그린다.
 * 바닥 마름모 f 로 그 판의 부피(바닥부터 그림 위끝 너머까지)가 화면에 덮는 육각형을 세우고, 그 안의 화소 가운데 그 안에서 가장 많이
 * 쓴 색(나무)과 같은 색 계열(밝기를 뺀 비율이 0.035 안)인 것만 떼어 낸다. 등받이 아래 틈으로 보이는 방석은 사람 뒤라 남긴다.
 */
function backrest(under, f, depth) {
  const T = HALF / S;
  const [ox, oy] = f.origin;
  /** 돌린 바닥 좌표(gx 오른쪽 아래, gy 왼쪽 아래)와 높이 → PSD 점 */
  const at = (gx, gy, z) => [ox + (gx - gy) * T, oy + ((gx + gy) * T) / 2 - z * T];
  // 뒷모습의 돌림에서 등 쪽 판: 돌림 3 은 gx 가 d - depth ~ d(gy 는 0 ~ w), 돌림 2 는 gy 가 d - depth ~ d(gx 는 0 ~ w)
  const [[x0, x1], [y0, y1]] = TURN === 1 ? [[f.d - depth, f.d], [0, f.w]] : [[0, f.w], [f.d - depth, f.d]];
  const Z = (under.png.height + under.png.width) / T;
  const hex = [at(x0, y1, 0), at(x1, y1, 0), at(x1, y0, 0), at(x1, y0, Z), at(x0, y0, Z), at(x0, y1, Z)];
  const inHex = (x, y) => {
    let hit = false;
    for (let i = 0, j = hex.length - 1; i < hex.length; j = i++) {
      const [xi, yi] = hex[i];
      const [xj, yj] = hex[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const U = under.png;
  const [ux, uy] = under.box;
  const picked = new Uint8Array(U.width * U.height);
  const hist = new Map();
  for (let y = 0; y < U.height; y++)
    for (let x = 0; x < U.width; x++) {
      const i = (y * U.width + x) * 4;
      if (!U.data[i + 3] || !inHex(ux + x + 0.5, uy + y + 0.5)) continue;
      picked[y * U.width + x] = 1;
      if (U.data[i + 3] < 250) continue;
      const k = (U.data[i] << 16) | (U.data[i + 1] << 8) | U.data[i + 2];
      hist.set(k, (hist.get(k) ?? 0) + 1);
    }
  const main = [...hist].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (main === undefined) throw new Error(`뒷모습의 등받이(깊이 ${depth}칸) 자리에 그림이 없어요`);
  const tone = (r, g, b) => {
    const s = r + g + b || 1;
    return [r / s, g / s, b / s];
  };
  const wood = tone(main >> 16, (main >> 8) & 255, main & 255);
  const data = Buffer.alloc(U.width * U.height * 4);
  for (let p = 0; p < picked.length; p++) {
    if (!picked[p]) continue;
    const i = p * 4;
    const t = tone(U.data[i], U.data[i + 1], U.data[i + 2]);
    if (Math.hypot(t[0] - wood[0], t[1] - wood[1], t[2] - wood[2]) > 0.035) continue;
    U.data.copy(data, i, i, i + 4);
  }
  return crop({ width: U.width, height: U.height, data }, ux, uy);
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

/** 그룹을 고친 PSD 들(--psd=): 같은 이름의 그룹은 이것들의 것을 쓴다(뒤에 준 것이 먼저). 캔버스 크기가 <가구.psd> 와 같아야 좌표가 맞는다. */
const patches = args
  .filter((a) => a.startsWith("--psd="))
  .map((a) => {
    const p = readPsd(readFileSync(a.slice(6)), { useImageData: true });
    if (p.width !== psd.width || p.height !== psd.height) throw new Error(`${a.slice(6)} 의 캔버스(${p.width}×${p.height})가 ${file} 과 달라요`);
    return p;
  });
const groups = [...patches.reverse().flatMap((p) => p.children ?? []), ...(psd.children ?? [])];
/** 가구 그룹 이름의 앞: --group=<앞>(없으면 furniture.json 의 group, 그것도 없으면 물건 key 의 첫 마디 - bed_wood 면 bed) → 그룹 bed_front·bed_back */
const PREFIX = args.find((a) => a.startsWith("--group="))?.slice(8) ?? CONF.group ?? key.split("_")[0];
const group = (view) => groups.find((g) => g.children && g.name === `${PREFIX}_${view}`);

/**
 * 그림 조각 하나: 레이어면 그 레이어, 그룹이면 그 안의 레이어(칠·선)를 아래에서 위로 합친 것(레이어의 불투명도까지).
 * 숨김은 보지 않는다(PSD 는 그리던 중 숨긴 채 저장된다). 화면 거의 전체를 덮는 도움 레이어(반투명 바탕 등)는 뺀다.
 * 클리핑 레이어(바로 아래 레이어의 모양 안에만 칠해지는 것)는 포토샵처럼 그 아래 레이어의 모양 안에만 겹친다: 선을 칠 색으로 그리고
 * 화면 전체 크기의 검정 25% 를 클리핑해 어둡게 한 그룹이 있다(blossome_가구.psd 의 앞모습 왼쪽 이불). 클리핑의 바탕이 빠진
 * 레이어면 클리핑도 함께 빠진다.
 */
function piece(node) {
  const leaves = [];
  (function walk(n) {
    if (n.children) n.children.forEach(walk);
    else leaves.push(n);
  })(node);
  const big = (l) => l.imageData.width * l.imageData.height >= 0.9 * psd.width * psd.height;
  /** 바탕 레이어와 그 위에 클리핑된 레이어들 */
  const used = [];
  let last = null;
  for (const l of leaves) {
    if (!l.imageData?.width) continue;
    if (l.clipping) {
      if (last) last.clips.push(l);
      continue;
    }
    if (big(l)) {
      last = null;
      continue;
    }
    last = { l, clips: [] };
    used.push(last);
  }
  if (!used.length) return null;
  const x0 = Math.min(...used.map(({ l }) => l.left ?? 0));
  const y0 = Math.min(...used.map(({ l }) => l.top ?? 0));
  const W = Math.max(...used.map(({ l }) => (l.left ?? 0) + l.imageData.width)) - x0;
  const H = Math.max(...used.map(({ l }) => (l.top ?? 0) + l.imageData.height)) - y0;
  const data = Buffer.alloc(W * H * 4);
  /** (x, y) 에 색 rgb 를 덮개 a(0~1)로 겹친다(아래에서 위로) */
  const over = (o, rgb, a) => {
    const b = data[o + 3] / 255;
    const out = a + b * (1 - a);
    for (let c = 0; c < 3; c++) data[o + c] = Math.round((rgb[c] * a + data[o + c] * b * (1 - a)) / out);
    data[o + 3] = Math.round(out * 255);
  };
  for (const { l, clips } of used) {
    const d = l.imageData;
    const op = l.opacity ?? 1;
    for (let y = 0; y < d.height; y++)
      for (let x = 0; x < d.width; x++) {
        const i = (y * d.width + x) * 4;
        const a = (d.data[i + 3] / 255) * op;
        if (!a) continue;
        over(((y + (l.top ?? 0) - y0) * W + x + (l.left ?? 0) - x0) * 4, [d.data[i], d.data[i + 1], d.data[i + 2]], a);
      }
    // 클리핑: 바탕 레이어의 모양(그 불투명도) 안에서만
    for (const c of clips) {
      const cd = c.imageData;
      const cop = c.opacity ?? 1;
      for (let y = 0; y < d.height; y++)
        for (let x = 0; x < d.width; x++) {
          const ab = (d.data[(y * d.width + x) * 4 + 3] / 255) * op;
          if (!ab) continue;
          const px = x + (l.left ?? 0) - (c.left ?? 0);
          const py = y + (l.top ?? 0) - (c.top ?? 0);
          if (px < 0 || py < 0 || px >= cd.width || py >= cd.height) continue;
          const j = (py * cd.width + px) * 4;
          const a = (cd.data[j + 3] / 255) * cop * ab;
          if (!a) continue;
          over(((y + (l.top ?? 0) - y0) * W + x + (l.left ?? 0) - x0) * 4, [cd.data[j], cd.data[j + 1], cd.data[j + 2]], a);
        }
    }
  }
  return crop({ width: W, height: H, data }, x0, y0);
}

/** 조각들을 차례로 겹친다(PSD 좌표) */
function stack(parts) {
  return piece({ children: parts.map((p) => ({ left: p.box[0], top: p.box[1], imageData: { width: p.png.width, height: p.png.height, data: p.png.data } })) });
}

/** 두 조각이 함께 칠한 화소 수(PSD 좌표) */
function overlap(a, b) {
  const [x0, y0] = [Math.max(a.box[0], b.box[0]), Math.max(a.box[1], b.box[1])];
  const [x1, y1] = [Math.min(a.box[0] + a.box[2], b.box[0] + b.box[2]), Math.min(a.box[1] + a.box[3], b.box[1] + b.box[3])];
  const at = (p, x, y) => p.png.data[((y - p.box[1]) * p.png.width + x - p.box[0]) * 4 + 3];
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (at(a, x, y) && at(b, x, y)) n++;
  return n;
}

/**
 * 그룹 안의 조각 이름: 빈 가구(_under·under_base), 누운 사람 밑에 드러나는 조각(under_<무엇>), 먼(오른쪽 위)·가까운(왼쪽 아래) 사람의
 * 이불(_over_r·over_right / _over_l·over_left), 두 사람 다음 조각(_over), 누운 곰(character_r·character_l).
 * 이불이 둘 다 같은 이름(over_left 둘)이면 위에 있는(먼) 것을 r 로 본다.
 */
function piecesOf(g) {
  const kids = g.children ?? [];
  const named = (re) => kids.filter((k) => re.test(k.name ?? ""));
  // 조각 이름이 하나도 없는 그룹(책장·의자·책상): 그룹 전체가 빈 가구 한 장
  if (!named(/(_under|under_\w+|_over|_over_[rl]|over_(right|left)|character_[rl])$/).length) return { under: piece(g), r: null, l: null, top: null, chars: {} };
  const one = (re, what) => {
    const k = named(re)[0];
    if (!k) throw new Error(`${g.name} 안에서 ${what}(${re}) 를 찾지 못했어요`);
    return piece(k);
  };
  const base = one(/(_under|under_base)$/, "빈 가구");
  const extra = named(/under_(?!base)\w+$/).map(piece).filter(Boolean);
  let r = named(/(_over_r|over_right)$/).map(piece)[0];
  let ls = named(/(_over_l|over_left)$/).map(piece);
  if (!r && ls.length === 2) {
    ls = [...ls].sort((a, b) => a.box[1] + a.box[3] / 2 - (b.box[1] + b.box[3] / 2));
    r = ls[0];
    ls = [ls[1]];
  }
  if (!r || !ls[0]) {
    if (r || ls.length) throw new Error(`${g.name} 안에서 두 사람의 이불 조각을 찾지 못했어요`);
    return { under: extra.length ? stack([base, ...extra]) : base, r: null, l: null, top: null, chars: {} };
  }
  const l = ls[0];
  // 드러나는 조각마다 이불과 더 많이 겹치는 사람의 몫(둘 다 안 겹치면 빈 가구에 합친다)
  const mine = { r: [], l: [], none: [] };
  for (const p of extra) {
    const [nr, nl] = [overlap(p, r), overlap(p, l)];
    const who = nr === 0 && nl === 0 ? "none" : nr > nl ? "r" : "l";
    console.log(`  드러나는 조각 ${p.box.join(",")}: 이불과 겹침 r ${nr} · l ${nl} → ${who === "none" ? "빈 가구" : who}`);
    mine[who].push(p);
  }
  const under = mine.none.length ? stack([base, ...mine.none]) : base;
  const top = named(/_over$/)[0];
  const chars = { r: named(/character_r$/)[0], l: named(/character_l$/)[0] };
  const below = (ps) => (ps.length ? (ps.length === 1 ? ps[0] : stack(ps)) : null);
  return { under, r, l, underR: below(mine.r), underL: below(mine.l), top: top ? piece(top) : null, chars };
}
const tmp = mkdtempSync(join(tmpdir(), "furniture-art-"));
mkdirSync(OUT, { recursive: true });
const views = {};
let size = null;
for (const [view, side] of [
  ["front", "face"],
  ["back", "back"],
]) {
  const g = group(view);
  if (!g) throw new Error(`그룹 ${PREFIX}_${view} 를 찾지 못했어요`);
  const found = piecesOf(g);
  // 누워 자는 가구(침대)는 두 사람의 이불 조각까지
  const bed = Boolean(found.r);
  const parts = bed ? { under: found.under, r: found.r, l: found.l } : { under: found.under };
  if (found.underR) parts.underR = found.underR;
  if (found.underL) parts.underL = found.underL;
  if (found.top) parts.top = widen(parts.under, found.top);
  else if (view === "back" && bed) parts.top = headboard(parts.under);
  const f = floor(mask([parts.under, ...(parts.top ? [parts.top] : [])]));
  if (view === "back" && !parts.top && CONF.back) parts.top = backrest(parts.under, f, CONF.back);
  const m = mask(Object.values(parts));
  const v = { origin: f.origin };
  for (const [name, p] of Object.entries(parts)) {
    // 사용자가 칠한 테두리는 그린 색 그대로, line(없으면 LINE_WIDTH) 배로 굵게
    const lines = thickenOutlines(p.png.data, p.png.width, p.png.height, CONF.line ?? LINE_WIDTH);
    console.log(`  ${view}-${name}: 테두리 ${lines.map((o) => `${o.c} 폭 ${o.width.toFixed(1)}px → 반지름 ${o.r}`).join(", ") || "없음"}`);
    // 파일 이름은 소문자와 줄표(underL → under-l)
    const file = `${view}-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
    const png = join(tmp, `${file}.png`);
    writeFileSync(png, PNG.sync.write(p.png));
    execFileSync("cwebp", ["-quiet", "-lossless", "-z", "9", png, "-o", join(OUT, `${file}.webp`)]);
    v[name] = p.box;
  }
  if (bed) {
    if (found.chars.r && found.chars.l) v.sleep = { r: fit(found.chars.r, side), l: fit(found.chars.l, side) };
    else {
      v.sleep = CONF.sleep?.[view];
      if (!v.sleep) throw new Error(`${g.name} 에 누운 곰(character_r·character_l)이 없어 scripts/furniture.json 의 ${key}.sleep.${view} 에 머리 가운데·각도를 적어 주세요`);
    }
  }
  v.outline = outline(m);
  views[view] = v;
  console.log(`${view}: 바닥 위 꼭짓점 ${f.origin}, 너비 ${f.w.toFixed(3)}칸 · 깊이 ${f.d.toFixed(3)}칸${v.sleep ? `, 머리 ${JSON.stringify(v.sleep)}` : ""}, 윤곽 점 ${v.outline.length}개`);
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
const art = { dir: `/${OUT.replace(/^public\//, "")}`, size: size.map((v) => Math.round(v * 1000) / 1000), turn: TURN, center: Boolean(CONF.center), ...views };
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
