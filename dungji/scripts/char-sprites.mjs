// 캐릭터 PSD 를 둥지 사람 그림(스프라이트)으로 만든다: 캐릭터(곰·토끼·고양이)·방향마다 옷장의 색으로 칠한 그림, 옷 덧그림, 눈(뜬 눈·감은 눈), 기준점.
//   node --experimental-strip-types scripts/char-sprites.mjs <캐릭터.psd> [출력 폴더=public/chars]
//   → <출력 폴더>/{cat,bear,rabbit}/{se,ne}-<색>.png, {se,ne}-<옷>.png, se-eyes-{open,closed}.png, meta.json 의 se·ne
//
// PSD 의 짜임(character_1.psd): 그룹 front(5시, 오른쪽 아래를 봄)·back(1시, 오른쪽 위를 봄, 뒷모습) 안에 부위마다 칠 레이어와
// 선 레이어(이름에 line)가 아래에서 위로 쌓여 있다. 그 안의 그룹 ear_cat·ear_bear·ear_rabbit 은 캐릭터마다 귀라 그 캐릭터의
// 것만 쓰고, 이름 끝의 괄호 "(bear,rabbit)" 는 그 캐릭터들에게만 쓴다(고양이의 뒷모습은 꼬리 없음). eyes_1·eyes_2 는 뜬 눈·감은 눈
// (코 포함), 맨 위의 anchor_stand 는 기준점(모자·망토·안경 그림의 기준점을 여기에 겹친다). 7시·11시는 화면이 좌우로 뒤집어 쓴다.
// 세 캐릭터는 같은 몸에 머리·귀만 달라 줄이지 않고 PSD 크기 그대로(1px = 그림 1px) 뽑는다: 모든 캐릭터가 한 비율이다.
//
// 칠: 칠 레이어는 옷장의 색, 선 레이어는 그 색을 LINE 만큼 어둡게(색마다 같은 비율), 눈은 짙은 갈색. 방을 작게 볼 때도 보이게
// 선은 THICK 만큼, 눈은 1px 두껍게 한다(그린 선의 부드러운 가장자리는 그대로 넓힌다). THICK 은 선 면적으로 정한다: 그린 선을
// 2px 원판으로 넓힌 선의 1.3배(scripts/outline.mjs 의 LINE_WIDTH·charThick, 사용자가 정한 선 굵기).
// 옷(상황복·시즌 옷·짝 옷)은 원래 그림 위에 겹치는 덧그림이다: 머리·귀가 아닌 부위(몸·팔·다리·꼬리)를 옷 바탕과 무늬로, 그 선을
// 옷 색을 LINE 만큼 어둡게 칠하고, 그 위를 덮는 머리·귀 자리는 비운다.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { initializeCanvas, readPsd } from "ag-psd";
import { PNG } from "pngjs";
import { COLORS, OUTFIT_FILLS } from "../shared/look.ts";
import { charThick, thickenSoft } from "./outline.mjs";

const [file, outRoot = "public/chars"] = process.argv.slice(2);
if (!file) {
  console.error("node scripts/char-sprites.mjs <캐릭터.psd> [출력 폴더=public/chars]");
  process.exit(1);
}
/** 선 색: 몸(옷) 색을 LINE 만큼 어둡게. 0.2 는 몸 색의 0.8배(사용자가 정한 진하기: 캐릭터 색보다 20% 어둡게). */
const LINE = Number(process.env.LINE ?? 0.2);
const EYE = [0x3a, 0x2e, 0x2a];
const VIEWS = [
  ["se", "front"],
  ["ne", "back"],
];

initializeCanvas(
  () => {
    throw new Error("캔버스는 쓰지 않는다");
  },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
);
const psd = readPsd(readFileSync(file), { useImageData: true });
const W = psd.width;
const H = psd.height;
const top = psd.children ?? [];
const groupOf = (name) => {
  const g = top.find((l) => l.name === name && l.children);
  if (!g) throw new Error(`그룹 ${name} 이 없어요`);
  return g;
};
/** 선을 두껍게 하는 반지름(원본 px, 소수도): 앞·뒷모습의 모든 선 레이어를 BASE_THICK 원판으로 넓힌 면적의 LINE_WIDTH 배가 되게 */
const THICK = (() => {
  const lines = [];
  (function walk(ls) {
    for (const l of ls ?? []) {
      if (l.children) walk(l.children);
      else if (/line/.test(l.name ?? "") && l.imageData?.width) {
        const { width: w, height: h, data } = l.imageData;
        lines.push({ w, h, a: Float32Array.from({ length: w * h }, (_, i) => data[i * 4 + 3] / 255) });
      }
    }
  })([groupOf("front"), groupOf("back")]);
  return charThick(lines);
})();
console.log(`선을 넓히는 반지름 ${THICK.toFixed(2)}px`);
/** PSD 의 캐릭터: 귀 그룹 ear_<캐릭터> 의 이름 */
const CHARS = [...new Set(groupOf("front").children.map((l) => l.name?.match(/^ear_(\w+)$/)?.[1]).filter(Boolean))];

const darken = (rgb, k) => rgb.map((v) => Math.round(v * (1 - k)));
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** 레이어 하나의 투명도(0~1)를 레이어 자리(x0,y0)·크기와 함께 */
function alphaOf(l) {
  const { width: w, height: h, data } = l.imageData;
  const a = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = data[i * 4 + 3] / 255;
  return { x0: l.left ?? 0, y0: l.top ?? 0, w, h, a };
}

/** 원 모양으로 넓힌다(반지름 r 안의 가장 진한 값): 선이 두꺼워지고 가장자리의 부드러움은 그대로 */
function thicken(p, r) {
  const offs = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) offs.push([dx, dy]);
  const w = p.w + 2 * r;
  const h = p.h + 2 * r;
  const a = new Float32Array(w * h);
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const v = p.a[y * p.w + x];
      if (!v) continue;
      for (const [dx, dy] of offs) {
        const k = (y + r + dy) * w + (x + r + dx);
        if (a[k] < v) a[k] = v;
      }
    }
  return { x0: p.x0 - r, y0: p.y0 - r, w, h, a };
}

/** 선을 원 모양으로 r 만큼(소수도) 넓힌다: 가장자리 한 칸은 걸친 만큼(outline.mjs 의 thickenSoft), 레이어는 그만큼 커진다 */
function thickenLine(p, r) {
  const R = Math.ceil(r);
  const w = p.w + 2 * R;
  const h = p.h + 2 * R;
  const a = new Float32Array(w * h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) a[(y + R) * w + x + R] = p.a[y * p.w + x];
  return { x0: p.x0 - R, y0: p.y0 - R, w, h, a: thickenSoft(a, w, h, r) };
}

/**
 * 한 캐릭터·한 방향의 부위들(아래에서 위로): kind 는 fill(칠)·line(선), head 는 머리·귀(옷이 덮지 않는 곳).
 * 눈(eyes_…)은 따로: 이름 차례로 뜬 눈·감은 눈.
 */
function partsOf(group, char) {
  const parts = [];
  const eyes = [];
  (function walk(ls, head) {
    for (const l of ls ?? []) {
      const name = l.name ?? "";
      const ear = name.match(/^ear_(\w+)$/);
      if (l.children) {
        if (ear ? ear[1] === char : !l.hidden) walk(l.children, head || Boolean(ear));
        continue;
      }
      if (!l.imageData || !l.imageData.width) continue;
      if (/^eyes/.test(name)) {
        eyes.push({ name, p: thicken(alphaOf(l), 1) });
        continue;
      }
      const only = name.match(/\(([^)]*)\)\s*$/);
      if (only && !only[1].split(",").map((s) => s.trim()).includes(char)) continue;
      if (l.hidden) continue;
      const line = /line/.test(name);
      parts.push({ name, kind: line ? "line" : "fill", head: head || /^head/.test(name), raw: alphaOf(l), p: line ? thickenLine(alphaOf(l), THICK) : alphaOf(l) });
    }
  })(group.children, false);
  eyes.sort((a, b) => a.name.localeCompare(b.name));
  return { parts, eyes };
}

/** 그려진 범위(투명도 20/255 넘는 곳, PSD 좌표, 끝 포함) */
function bboxOf(ps) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (const p of ps)
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++)
        if (p.a[y * p.w + x] > 20 / 255) {
          x0 = Math.min(x0, p.x0 + x);
          y0 = Math.min(y0, p.y0 + y);
          x1 = Math.max(x1, p.x0 + x);
          y1 = Math.max(y1, p.y0 + y);
        }
  return { x0, y0, x1, y1 };
}

// 합성: 미리 곱한 색(r·g·b·a, 0~1)으로 아래에서 위로 겹친다. 캔버스 하나를 다시 쓴다.
const acc = new Float32Array(W * H * 4);
/** layers: { p, color(x, y) → [r,g,b] | null(그 자리를 지운다) } 의 차례. crop 만큼 잘라 PNG 로. */
function compose(layers, crop) {
  acc.fill(0);
  for (const { p, color, erase } of layers)
    for (let y = 0; y < p.h; y++) {
      const Y = p.y0 + y;
      if (Y < 0 || Y >= H) continue;
      for (let x = 0; x < p.w; x++) {
        const a = p.a[y * p.w + x];
        if (!a) continue;
        const X = p.x0 + x;
        if (X < 0 || X >= W) continue;
        const o = (Y * W + X) * 4;
        if (erase) {
          for (let c = 0; c < 4; c++) acc[o + c] *= 1 - a;
          continue;
        }
        const rgb = color(X, Y);
        for (let c = 0; c < 3; c++) acc[o + c] = (rgb[c] / 255) * a + acc[o + c] * (1 - a);
        acc[o + 3] = a + acc[o + 3] * (1 - a);
      }
    }
  const w = crop.x1 - crop.x0;
  const h = crop.y1 - crop.y0;
  const png = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const X = crop.x0 + x;
      const Y = crop.y0 + y;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const s = (Y * W + X) * 4;
      const a = acc[s + 3];
      const o = (y * w + x) * 4;
      if (a <= 0) continue;
      for (let c = 0; c < 3; c++) png.data[o + c] = Math.round(Math.min(1, acc[s + c] / a) * 255);
      png.data[o + 3] = Math.round(a * 255);
    }
  return png;
}

/** 무늬: PSD 좌표로. 몸이 모든 캐릭터에 같아 무늬 자리도 같다. 바탕이면 false, 무늬 색이면 true */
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

/** 기준점: 맨 위 anchor_stand(또는 head_anchor…) 점 레이어의 가운데(PSD 좌표) */
const anchorLayer = top.find((l) => /^(anchor_stand|head_anchor)/.test(l.name ?? "") && l.imageData);
const anchor = (() => {
  if (!anchorLayer) return null;
  const b = bboxOf([alphaOf(anchorLayer)]);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
})();

for (const char of CHARS) {
  const outDir = join(outRoot, char);
  mkdirSync(outDir, { recursive: true });
  const meta = {};
  for (const [dir, groupName] of VIEWS) {
    const { parts, eyes } = partsOf(groupOf(groupName), char);
    const b = bboxOf(parts.map((q) => q.raw));
    const pad = Math.ceil(THICK) + 4;
    const crop = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + 1 + pad, y1: b.y1 + 1 + pad };
    for (const [key, col] of Object.entries(COLORS)) {
      const fill = hex(col.base);
      const line = darken(fill, LINE);
      const layers = parts.map((q) => ({ p: q.p, color: () => (q.kind === "line" ? line : fill) }));
      writeFileSync(join(outDir, `${dir}-${key}.png`), PNG.sync.write(compose(layers, crop)));
    }
    const cx = (b.x0 + b.x1) / 2;
    for (const [key, fill] of Object.entries(OUTFIT_FILLS)) {
      const base = hex(fill.base);
      const accent = fill.accent ? hex(fill.accent) : base;
      const line = darken(base, LINE);
      const layers = parts.map((q) =>
        q.head
          ? { p: q.p, erase: true }
          : { p: q.p, color: q.kind === "line" ? () => line : (x, y) => (fill.pattern && patternAt(fill.pattern, x, y, cx, b.y1) ? accent : base) },
      );
      writeFileSync(join(outDir, `${dir}-${key}.png`), PNG.sync.write(compose(layers, crop)));
    }
    // 발: 그림 맨 아래의 가운데, 기준점: 모자를 겹치는 점(모두 그림 px)
    meta[dir] = {
      w: crop.x1 - crop.x0,
      h: crop.y1 - crop.y0,
      feet: [Math.round(cx - crop.x0), Math.round(b.y1 - 8 - crop.y0)],
    };
    if (anchor) meta[dir].anchor = [Math.round(anchor[0] - crop.x0), Math.round(anchor[1] - crop.y0)];
    if (dir === "se") {
      const [open, closed] = eyes;
      if (open) writeFileSync(join(outDir, "se-eyes-open.png"), PNG.sync.write(compose([{ p: open.p, color: () => EYE }], crop)));
      if (closed) writeFileSync(join(outDir, "se-eyes-closed.png"), PNG.sync.write(compose([{ p: closed.p, color: () => EYE }], crop)));
    }
  }
  // 걷는 그림(se-walk…)은 화면이 쓰지 않는다: 예전 그림이 남지 않게 지운다
  for (const f of readdirSync(outDir)) if (/^se-walk\d/.test(f)) rmSync(join(outDir, f));
  // meta.json 에는 누운 모습·모자 위 귀(char-poses.mjs)도 있어 서 있는 모습만 바꿔 쓴다
  const metaPath = join(outDir, "meta.json");
  const old = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, "utf8")) : {};
  writeFileSync(metaPath, JSON.stringify({ ...old, ...meta }, null, 2));
  console.log(char, JSON.stringify(meta));
}
