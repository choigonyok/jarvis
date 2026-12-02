// 캐릭터 PSD 를 둥지 사람 그림(스프라이트)으로 만든다: 캐릭터(곰·토끼·고양이)·방향마다 옷장의 색으로 칠한 그림, 옷 덧그림, 눈(뜬 눈·감은 눈), 기준점.
//   node --experimental-strip-types scripts/char-sprites.mjs <캐릭터.psd> [출력 폴더=public/chars]
//   → <출력 폴더>/{cat,bear,rabbit}/{se,ne}-<색>.png, {se,ne}-<옷>.png, se-eyes-{open,closed}.png,
//     걷는 그림의 층 {se,ne}-w<차례>-<색|옷>.png, meta.json 의 se·ne(걷는 층은 walk)
//
// PSD 의 짜임(blossome_character.psd - 누운 그림 lay_front·lay_back 은 char-poses.mjs 가 읽는다): 그룹 front(5시, 오른쪽 아래를 봄)·back(11시, 왼쪽 위를 봄, 뒷모습 - 화면이 1시에는 뒤집는다) 안에 부위마다 칠 레이어와
// 선 레이어(이름에 line)가 아래에서 위로 쌓여 있다. 그 안의 그룹 ear_cat·ear_bear·ear_rabbit 은 캐릭터마다 귀라 그 캐릭터의
// 것만 쓰고, 이름 끝의 괄호 "(bear,rabbit)" 는 그 캐릭터들에게만 쓴다(뒷모습 꼬리는 고양이 것 tail(cat), 곰·토끼 것 tail(bear,rabbit)).
// 레이어는 숨겨져 있어도 쓴다(PSD 는 한 캐릭터만 보이게 두고, 그리던 중 가린 레이어도 숨긴 채 저장된다). eyes_1·eyes_2 는 뜬 눈·감은 눈
// (코 포함), 맨 위의 anchor_stand 는 기준점(모자·망토·안경 그림의 기준점을 여기에 겹친다). 7시·1시는 화면이 좌우로 뒤집어 쓴다(src/life/sprite.tsx).
// 세 캐릭터는 같은 몸에 머리·귀만 달라 줄이지 않고 PSD 크기 그대로(1px = 그림 1px) 뽑는다: 모든 캐릭터가 한 비율이다.
//
// 칠: 칠 레이어는 옷장의 색, 선 레이어는 그 색을 LINE 만큼 어둡게(색마다 같은 비율), 눈은 짙은 갈색. 방을 작게 볼 때도 보이게
// 선은 THICK(2px, scripts/outline.mjs 의 CHAR_THICK) 만큼, 눈은 1px 두껍게 한다(그린 선의 부드러운 가장자리는 그대로 넓힌다).
// 옷(상황복·시즌 옷·짝 옷)은 원래 그림 위에 겹치는 덧그림이다: 머리·귀가 아닌 부위(몸·팔·다리·꼬리)를 옷 바탕과 무늬로, 그 선을
// 옷 색을 LINE 만큼 어둡게 칠하고, 그 위를 덮는 머리·귀 자리는 비운다.
// 걷는 그림: 팔·다리 레이어(arm_l·arm_line_l·leg_r… - limbOf)를 따로 떼어 PSD 의 차례대로 층으로 나눠 뽑는다(먼 다리·몸·가까운 다리·
// 팔 둘·머리). 화면(src/life/sprite.tsx 의 limbMove)이 팔·다리 층만 몸에 붙은 점(pivot)을 축으로 앞뒤로 흔든다. 먼 팔·먼 다리는
// 몸에 가린 곳까지 칠이 통째로 그려져 있어 흔들어도 빈 곳이 없다. 먼 팔은 몸 위 레이어라 가려질 몸 자리(hide·body)를 따로 뽑고,
// 칠만 있고 선이 없는 가장자리(몸 쪽)에는 그린 선과 같은 폭의 선(edge)을 칠 모양 그대로 둘러 뽑는다. 뒷모습은 PSD 에
// 다리가 하나만 그려져 있어 그 다리만 흔든다(다른 다리를 그려 넣으면 leg_r·leg_line_r 로 저절로 층이 된다).

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { initializeCanvas, readPsd } from "ag-psd";
import { PNG } from "pngjs";
import { COLORS, OUTFIT_FILLS } from "../shared/look.ts";
import { CHAR_THICK } from "./outline.mjs";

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
/** 선을 두껍게 하는 반지름(원본 px) */
const THICK = CHAR_THICK;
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

/**
 * 걸을 때 흔드는 팔·다리: 레이어 이름이 arm_l·arm_line_l·leg_r·leg_line_r 처럼 부위와 캐릭터의 왼쪽(l)·오른쪽(r)으로 끝난다
 * (PSD 의 led_line_r 은 leg 의 오타라 같이 읽는다). 그 밖의 레이어는 null.
 */
const limbOf = (name) => {
  const m = name.match(/^(arm|leg|led)_(?:line_)?([lr])\b/);
  return m ? `${m[1] === "arm" ? "arm" : "leg"}_${m[2]}` : null;
};

/**
 * 한 캐릭터·한 방향의 부위들(아래에서 위로): kind 는 fill(칠)·line(선), head 는 머리·귀(옷이 덮지 않는 곳), limb 은 걸을 때
 * 흔드는 팔·다리(limbOf). 눈(eyes_…)은 따로: 이름 차례로 뜬 눈·감은 눈.
 * 레이어의 숨김은 보지 않는다: PSD 는 한 캐릭터를 보이게 두고 저장해 다른 캐릭터의 귀·꼬리(캐릭터 몫 레이어 - 귀 그룹
 * ear_<캐릭터>, 이름 끝 괄호 "(bear,rabbit)")가 숨어 있고, 그리던 중 가린 레이어(뒤에 있는 팔을 그리려고 숨긴 머리)도 숨긴 채 저장된다.
 * 숨긴 그룹은 (귀 그룹 말고) 건너뛴다.
 */
function partsOf(group, char) {
  const parts = [];
  const eyes = [];
  (function walk(ls, head, inEar) {
    for (const l of ls ?? []) {
      const name = l.name ?? "";
      const ear = name.match(/^ear_(\w+)$/);
      if (l.children) {
        if (ear ? ear[1] === char : !l.hidden) walk(l.children, head || Boolean(ear), inEar || Boolean(ear));
        continue;
      }
      if (!l.imageData || !l.imageData.width) continue;
      if (/^eyes/.test(name)) {
        eyes.push({ name, p: thicken(alphaOf(l), 1) });
        continue;
      }
      const only = name.match(/\(([^)]*)\)\s*$/);
      if (only && !only[1].split(",").map((s) => s.trim()).includes(char)) continue;
      const line = /line/.test(name);
      parts.push({ name, kind: line ? "line" : "fill", head: head || /^head/.test(name), ear: Boolean(inEar), limb: limbOf(name), raw: alphaOf(l), p: line ? thicken(alphaOf(l), THICK) : alphaOf(l) });
    }
  })(group.children, false, false);
  eyes.sort((a, b) => a.name.localeCompare(b.name));
  return { parts, eyes };
}

/**
 * 걷는 그림의 층: 부위를 아래에서 위로 훑어 같은 팔·다리(또는 흔들지 않는 부위)가 이어지는 동안을 한 층으로 묶는다.
 * 앞모습이면 먼 다리·몸·가까운 다리·먼 팔·가까운 팔·머리, 화면은 이 차례로 겹치고 팔·다리 층만 축(pivot)을 중심으로 돌린다.
 */
function layersOf(parts) {
  const layers = [];
  for (const q of parts) {
    const last = layers[layers.length - 1];
    if (last && last.limb === q.limb) last.parts.push(q);
    else layers.push({ limb: q.limb, parts: [q] });
  }
  return layers;
}

/**
 * 팔·다리가 몸에 붙은 점(돌리는 축, PSD 좌표): 칠 레이어의 무게 중심 세로줄에서 칠이 시작하는 높이. 팔은 어깨, 다리는 엉덩이 쪽이다.
 */
function pivotOf(fills) {
  let sx = 0;
  let sa = 0;
  for (const p of fills)
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++) {
        const a = p.a[y * p.w + x];
        sx += (p.x0 + x) * a;
        sa += a;
      }
  const cx = sx / sa;
  let top = Infinity;
  for (const p of fills) {
    const x = Math.round(cx) - p.x0;
    if (x < 0 || x >= p.w) continue;
    for (let y = 0; y < p.h; y++)
      if (p.a[y * p.w + x] > 0.5) {
        top = Math.min(top, p.y0 + y);
        break;
      }
  }
  return [cx, top];
}

/** 사용자가 그린 선의 폭(넓히기 전, 원본 px): 선이 없는 칠 가장자리에 두르는 선(edgeLine)도 이 폭 */
const EDGE_W = 5.5;

/**
 * 칠 가장자리 중 그린 선이 없는 곳의 선(PSD 좌표의 투명도, 넓히기 전): 칠(투명도 0.5 넘는 곳)의 경계 화소 가운데 그린 선이
 * 닿지 않은 것을 가운데로 폭 EDGE_W 의 띠를 두른다. 먼 팔은 몸·머리에 가린 쪽(안쪽)을 칠만 하고 선은 바깥쪽에만 그려져 있어,
 * 흔들려 몸 밖으로 나오면 안쪽이 선 없이 끊겨 보인다. 모양은 칠 그대로 따른다.
 */
function edgeLine(fills, lines) {
  const b = bboxOf(fills);
  const m = Math.ceil(EDGE_W) + 2;
  const x0 = b.x0 - m;
  const y0 = b.y0 - m;
  const w = b.x1 - b.x0 + 1 + 2 * m;
  const h = b.y1 - b.y0 + 1 + 2 * m;
  const grid = (ps, cut) => {
    const g = new Uint8Array(w * h);
    for (const p of ps)
      for (let y = 0; y < p.h; y++)
        for (let x = 0; x < p.w; x++) {
          const X = p.x0 + x - x0;
          const Y = p.y0 + y - y0;
          if (X >= 0 && Y >= 0 && X < w && Y < h && p.a[y * p.w + x] > cut) g[Y * w + X] = 1;
        }
    return g;
  };
  const inside = grid(fills, 0.5);
  const inked = grid(lines, 0.3);
  const ink = [];
  for (let i = 0; i < w * h; i++) if (inked[i]) ink.push([i % w, (i / w) | 0]);
  // 경계 화소: 칠 안이면서 네 이웃 중 칠 밖이 있는 곳. 그린 선이 반 폭 + 1.5px 안에 있으면 선이 있는 경계다.
  const near = (EDGE_W / 2 + 1.5) ** 2;
  const bare = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!inside[i] || (inside[i - 1] && inside[i + 1] && inside[i - w] && inside[i + w])) continue;
      if (!ink.some(([lx, ly]) => (lx - x) ** 2 + (ly - y) ** 2 <= near)) bare.push([x, y]);
    }
  const a = new Float32Array(w * h);
  const r = EDGE_W / 2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let d = Infinity;
      for (const [bx, by] of bare) d = Math.min(d, (bx - x) ** 2 + (by - y) ** 2);
      a[y * w + x] = Math.max(0, Math.min(1, r + 0.5 - Math.sqrt(d)));
    }
  return { x0, y0, w, h, a };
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
    const pad = THICK + 4;
    const crop = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + 1 + pad, y1: b.y1 + 1 + pad };
    for (const [key, col] of Object.entries(COLORS)) {
      const fill = hex(col.base);
      const line = darken(fill, LINE);
      const layers = parts.map((q) => ({ p: q.p, color: () => (q.kind === "line" ? line : fill) }));
      writeFileSync(join(outDir, `${dir}-${key}.png`), PNG.sync.write(compose(layers, crop)));
      // 귀만(서 있는 그림과 같은 크기·자리): 귀 사이로 쓰는 모자(산타 모자)는 모자 아래 장·귀·모자 위 장 차례로 겹친다
      const ears = parts.filter((q) => q.ear).map((q) => ({ p: q.p, color: () => (q.kind === "line" ? line : fill) }));
      if (ears.length) writeFileSync(join(outDir, `${dir}-ears-${key}.png`), PNG.sync.write(compose(ears, crop)));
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
    // 걷는 그림: 층마다(<방향>-w<차례>-<색|옷>.png) 그 층만 잘라 뽑고, 서 있는 그림 안의 자리(at)·크기와 팔·다리의 축을 meta 에.
    // 머리만 있는 층은 옷 덧그림이 없다(옷은 머리·귀를 덮지 않는다).
    const walk = [];
    const ls = layersOf(parts);
    const arms = ls.flatMap((l, i) => (l.limb?.startsWith("arm") ? [i] : []));
    const far = arms.length > 1 ? arms[0] : -1;
    ls.forEach((layer, i) => {
      const lb = bboxOf(layer.parts.map((q) => q.p));
      const lc = { x0: lb.x0 - 2, y0: lb.y0 - 2, x1: lb.x1 + 3, y1: lb.y1 + 3 };
      const head = layer.parts.every((q) => q.head);
      const one = { at: [lc.x0 - crop.x0, lc.y0 - crop.y0], w: lc.x1 - lc.x0, h: lc.y1 - lc.y0 };
      // 먼 팔(팔 둘 중 먼저 그린 것)은 몸 위 레이어라 몸 자리 그림 둘(검정의 투명도, 같은 자리 hide)을 따로 뽑는다:
      // <방향>-w<차례>-hide.png 는 그 아래 흔들지 않는 층(몸·꼬리)의 칠·선에서 서 있을 때 그 팔이 덮던 자리를 뺀 곳 - 화면이 이 자리를
      // 가린 채 팔을 그려, 흔들려 몸 안으로 들어간 팔은 몸 뒤로 간다. <방향>-w<차례>-body.png 는 몸 자리 전부 - 선이 없는 칠
      // 가장자리에 두른 선(<방향>-w<차례>-edge.png, 흰색의 투명도, edge)은 몸 밖으로 나온 곳에서만 보인다(서 있을 때 모습은 그린 그대로).
      if (i === far) {
        const under = ls.slice(0, i).filter((l) => !l.limb && !l.parts.every((q) => q.head)).flatMap((l) => l.parts);
        if (under.length) {
          const hb = bboxOf(under.map((q) => q.p));
          const hc = { x0: hb.x0 - 2, y0: hb.y0 - 2, x1: hb.x1 + 3, y1: hb.y1 + 3 };
          const body = under.map((q) => ({ p: q.p, color: () => [0, 0, 0] }));
          writeFileSync(join(outDir, `${dir}-w${i}-hide.png`), PNG.sync.write(compose([...body, ...layer.parts.map((q) => ({ p: q.p, erase: true }))], hc)));
          writeFileSync(join(outDir, `${dir}-w${i}-body.png`), PNG.sync.write(compose(body, hc)));
          one.hide = { at: [hc.x0 - crop.x0, hc.y0 - crop.y0], w: hc.x1 - hc.x0, h: hc.y1 - hc.y0 };
          const edge = thicken(edgeLine(layer.parts.filter((q) => q.kind === "fill").map((q) => q.raw), layer.parts.filter((q) => q.kind === "line").map((q) => q.raw)), THICK);
          const eb = bboxOf([edge]);
          if (eb.x1 >= 0) {
            const ec = { x0: eb.x0 - 2, y0: eb.y0 - 2, x1: eb.x1 + 3, y1: eb.y1 + 3 };
            writeFileSync(join(outDir, `${dir}-w${i}-edge.png`), PNG.sync.write(compose([{ p: edge, color: () => [255, 255, 255] }], ec)));
            one.edge = { at: [ec.x0 - crop.x0, ec.y0 - crop.y0], w: ec.x1 - ec.x0, h: ec.y1 - ec.y0 };
          }
        }
      }
      for (const [key, col] of Object.entries(COLORS)) {
        const fill = hex(col.base);
        const line = darken(fill, LINE);
        const layers = layer.parts.map((q) => ({ p: q.p, color: () => (q.kind === "line" ? line : fill) }));
        writeFileSync(join(outDir, `${dir}-w${i}-${key}.png`), PNG.sync.write(compose(layers, lc)));
      }
      if (!head)
        for (const [key, fill] of Object.entries(OUTFIT_FILLS)) {
          const base = hex(fill.base);
          const accent = fill.accent ? hex(fill.accent) : base;
          const line = darken(base, LINE);
          const layers = layer.parts.map((q) =>
            q.head
              ? { p: q.p, erase: true }
              : { p: q.p, color: q.kind === "line" ? () => line : (x, y) => (fill.pattern && patternAt(fill.pattern, x, y, cx, b.y1) ? accent : base) },
          );
          writeFileSync(join(outDir, `${dir}-w${i}-${key}.png`), PNG.sync.write(compose(layers, lc)));
        }
      if (head) one.head = true;
      if (layer.limb) {
        const [px, py] = pivotOf(layer.parts.filter((q) => q.kind === "fill").map((q) => q.raw));
        one.limb = layer.limb;
        one.pivot = [Math.round(px - crop.x0), Math.round(py - crop.y0)];
      }
      walk.push(one);
    });
    meta[dir].walk = walk;
    if (dir === "se") {
      const [open, closed] = eyes;
      if (open) writeFileSync(join(outDir, "se-eyes-open.png"), PNG.sync.write(compose([{ p: open.p, color: () => EYE }], crop)));
      if (closed) writeFileSync(join(outDir, "se-eyes-closed.png"), PNG.sync.write(compose([{ p: closed.p, color: () => EYE }], crop)));
    }
  }
  // 예전 걷기 프레임(se-walk…)과 지난번 걷는 그림의 층(층 수가 줄면 남는다)이 남지 않게: 이번에 쓴 것만 둔다
  for (const f of readdirSync(outDir)) {
    const w = f.match(/^(se|ne)-w(\d+)-/);
    const one = w && meta[w[1]].walk[Number(w[2])];
    const stale = w && (!one || (/-(hide|body)\.png$/.test(f) && !one.hide) || (f.endsWith("-edge.png") && !one.edge));
    if (/^se-walk\d/.test(f) || stale) rmSync(join(outDir, f));
  }
  // meta.json 에는 누운 모습·모자 위 귀(char-poses.mjs)도 있어 서 있는 모습만 바꿔 쓴다
  const metaPath = join(outDir, "meta.json");
  const old = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, "utf8")) : {};
  writeFileSync(metaPath, JSON.stringify({ ...old, ...meta }, null, 2));
  console.log(char, JSON.stringify(meta));
}
