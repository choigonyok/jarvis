// 서 있는 그림(char-sprites.mjs) 밖의 그림을 PSD 에서 뽑는다: 침대에 누운 모습과, 머리에 쓰거나 몸에 두르는 것(모자·망토).
// 서 있는 그림과 같은 비율 K, 같은 선 굵기(그린 선을 2px 원판으로 넓힌 선 면적의 1.3배: outline.mjs 의 charThick), 같은 선 색
// (몸 색을 LINE 만큼 어둡게)으로 만든다. 쓰는 것은 사용자가 칠한 테두리를 어둡게 하고 1.3배로 굵게 한다(darkenOutlines·thickenOutlines).
//
//   누운 모습: node --experimental-strip-types scripts/char-poses.mjs lie <character_lying.psd>
//     그룹 lay_front(얼굴이 보임)·lay_back(뒤통수 쪽이 보임) 안에 부위마다 칠 레이어와 선 레이어(이름에 line)가 아래에서
//     위로 쌓여 있다. 그 안의 그룹 ear_cat·ear_bear·ear_rabbit 은 캐릭터마다 귀라 그 캐릭터의 것만 쓰고(숨긴 그룹이어도),
//     eyes_… 는 감은 눈(코 포함)이라 보이는 것만 눈 색으로, 맨 위의 anchor_lay 는 기준점이다.
//     사용자는 침대 그림(furniture-art.mjs)에 누운 곰처럼 머리가 왼쪽 위(lay_front)·오른쪽 아래(lay_back)로 그렸다. 화면은
//     얼굴 그림을 머리가 오른쪽 위·발이 왼쪽 아래, 뒤통수 그림을 머리가 왼쪽 아래·발이 오른쪽 위로 쓰므로(src/life/sprite.tsx 의
//     SleepingSprite) 좌우로 뒤집어 뽑는다. 그린 방향의 침대(돌림 1·3)에서는 화면이 다시 뒤집어 그린 그대로 보인다.
//     칠·선·눈은 서 있는 그림(char-sprites.mjs)과 같다: 선 색은 몸 색을 LINE 만큼 어둡게, 선은 charThick 만큼, 눈은 1px 두껍게.
//     → public/chars/{bear,rabbit,cat}/lie-{face,back}-<색>.png, 각 폴더 meta.json 의 lie(크기·머리 가운데와 반지름·기준점)
//   모자 위 귀: node --experimental-strip-types scripts/char-poses.mjs ears <모자위귀.psd>
//     레이어 "곰귀·토끼귀·고양귀"(앞모습에서 모자에 가려지는 쪽 귀를 모자 위로 다시 그린 것)
//     → public/chars/{bear,rabbit,cat}/ears-se-<색>.png, 각 폴더 meta.json 의 ears(크기·기준점)
//   쓰는 것: node --experimental-strip-types scripts/char-poses.mjs wear <그림.psd> <폴더> [옵션] <방향>=<레이어> …
//     방향은 se(앞모습)·ne(뒷모습)·lie-face(누운 얼굴)·lie-back(누운 뒤통수), 그린 방향만 준다.
//     같은 이름의 레이어가 여럿이면 "이름#n"(아래 곧 배경 쪽에서 n번째)으로 고른다.
//     --no-ink: 그림의 검은 선이 캐릭터 몸의 선을 따라 그린 것이면 빼서, 아래 몸 그림의 선(몸 색의 어두운 색)이 보이게 한다.
//     --fit=<몸.psd>,…: 귀 사이에 얹는 모자. FRONT_EARS 에 적은 방향은 캐릭터마다 그 캐릭터의 가까운 귀 모양대로 판 그림
//       <방향>-<캐릭터>.png 를 따로 만든다(몸 레이어는 준 PSD 들에서 찾는다).
//     --dot=<방향>:<x>,<y>,<r>: 그 방향 그림의 PSD 점 (x,y) 에 반지름 r 의 눈 색 점(코)을 더한다.
//     산타 모자: … wear <산타.psd> hats/santa se=stand ne=stand2 lie-face=sleep2 lie-back=sleep1
//     산타 망토: … wear <산타망토.psd> capes/santa --no-ink "se=망또 앞" "ne=망또 뒤"
//     생일 고깔모자: … wear <왹져썬구리랑생일꼬깔콘.psd> hats/party --fit=<곰토끼.psd>,<누워용.psd> "se=stand22#2" ne=stand1 lie-face=sleep2 lie-back=sleep1
//     외계인 선글라스: … wear <왹져썬구리랑생일꼬깔콘.psd> glasses/alien --dot=lie-back:503,352,10 "se=stand22#1" ne=stand11 lie-face=sleep11 lie-back=sleep22
//       (선글라스를 쓴 누운 뒤통수에는 다리 위로 코가 보인다: 사용자가 그린 참고 그림)
//     → public/<폴더>/<방향>.png(캐릭터마다 판 방향은 <방향>-<캐릭터>.png), meta.json(방향마다 크기·기준점, 판 방향은 byChar)
//
// 기준점(anchor): 점 레이어의 가운데. 누운 PSD 에는 anchor_lay, 모자 위 귀의 PSD 에는 head_anchor…, 쓰는 것의 PSD 에는 서 있는
// 모습용(head_anchor_stand… 또는 head_anchor_1)과 누운 모습용(anchor_lay, 다른 누운 그림에 그린 것은 head_anchor_sleep…)이 있다.
// 화면은 캐릭터 그림의 기준점에 쓰는 것의 기준점을 겹쳐 놓는다. 세 캐릭터는 같은 몸에 머리·귀만 달라 그림 하나가 모두에게 맞는다.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { initializeCanvas, readPsd } from "ag-psd";
import { PNG } from "pngjs";
import { COLORS } from "../shared/look.ts";
import { charThick, darkenOutlines, thickenOutlines, thickenSoft } from "./outline.mjs";

/** PSD 1px → 그림 K px(서 있는 그림과 같다) */
const K = 881 / 881;
/** 선 색: 몸 색을 LINE 만큼 어둡게(char-sprites.mjs 와 같은 값: 몸 색의 0.8배) */
const LINE = Number(process.env.LINE ?? 0.2);
/** 눈 색(서 있는 그림의 눈과 같다) */
const EYE = [0x3a, 0x2e, 0x2a];
/**
 * 모자 앞에 오는 가까운 귀(--fit). 사용자가 그린 모자는 기준 캐릭터의 귀에 맞춰 파여 있다: 앞모습은 고양이(그 위에 화면이
 * 모자 위 귀 그림을 얹어 곰·토끼도 맞는다), 뒷모습·누운 모습은 곰. 귀가 다르게 생겨 모자 밑으로 들어가는 캐릭터만 적는다:
 * 귀 안의 한 점(seed)에서 선으로 막힌 곳까지 채운 영역과 그 둘레의 선만큼 모자를 판다. box 는 채우기가 넘지 않는 상자로,
 * 귀 윤곽이 끊긴 곳(뒷모습 귀 아래, 누운 얼굴 귀 밑동 아래)으로 머리까지 번지지 않게 막는다. 고양이 귀는 곰 귀와 같은
 * 자리라 두지 않고, 누운 뒤통수는 곰도 모자가 귀 아래를 덮어 두지 않는다. 모두 PSD px.
 */
const FRONT_EARS = {
  ne: { rabbit: { layer: "토끼2", seed: [610, 300], box: [430, 90, 780, 430] } },
  "lie-face": { rabbit: { layer: "토끼눕2", seed: [760, 400], box: [640, 280, 940, 430] } },
};
/** 귀 윤곽의 점선 틈을 닫는 반지름(원본 px) */
const EAR_CLOSE = 12;
const FIT_CHARS = ["bear", "rabbit", "cat"];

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
  /** 이름으로 레이어 하나. 같은 이름이 여럿이면 "이름#n" 으로 아래(배경 쪽)에서 n번째를 고른다(번호 없이 주면 멈춘다). */
  const find = (name) => {
    if (typeof name !== "string") return all.find((a) => name.test(a.name ?? ""));
    const same = all.filter((a) => a.name === name);
    if (same.length > 1) throw new Error(`레이어 ${name} 가 ${same.length}개예요: ${name}#1 처럼 아래에서 몇 번째인지 붙여 주세요`);
    if (same.length) return same[0];
    const m = name.match(/^(.*)#(\d+)$/);
    return m ? all.filter((a) => a.name === m[1])[Number(m[2]) - 1] : undefined;
  };
  /** 레이어를 PSD 캔버스 크기의 RGBA 로(레이어의 자리·불투명도 반영) */
  const canvas = (name) => {
    const l = find(name);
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

/** mask 가 1 인 곳까지의 제곱 거리(Felzenszwalb 거리 변환): 큰 반지름으로 넓히고 줄이는 데 쓴다 */
function distance(mask, W, H) {
  const INF = 1e12;
  const g = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = mask[i] ? 0 : INF;
  const n = Math.max(W, H);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const pass = (len) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  };
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = g[y * W + x];
    pass(H);
    for (let y = 0; y < H; y++) g[y * W + x] = d[y];
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = g[y * W + x];
    pass(W);
    for (let x = 0; x < W; x++) g[y * W + x] = d[x];
  }
  return g;
}
const grow = (mask, W, H, r) => distance(mask, W, H).map((v) => (v <= r * r ? 1 : 0));
const shrinkMask = (mask, W, H, r) => distance(mask.map((v) => (v ? 0 : 1)), W, H).map((v) => (v > r * r ? 1 : 0));

/** 4방향으로 이어진 곳을 채운다: ok(i) 인 곳만, 시작점들에서 */
function flood(starts, ok, W, H) {
  const out = new Uint8Array(W * H);
  const stack = starts.filter((i) => ok(i));
  for (const i of stack) out[i] = 1;
  while (stack.length) {
    const i = stack.pop();
    const x = i % W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (j < 0 || j >= W * H || out[j] || !ok(j)) continue;
      out[j] = 1;
      stack.push(j);
    }
  }
  return out;
}

/**
 * 모자 앞에 오는 귀(FRONT_EARS 하나)의 영역: 점선 틈을 닫은 선으로 막힌 귀 안을 씨앗에서 채우고, 그 안에 갇힌 칸(귀 안쪽 선)과
 * 둘레의 선까지. 몸 레이어(PSD 캔버스 RGBA)에서.
 */
function frontEar(rgba, W, H, { seed, box }) {
  const n = W * H;
  const ink = inkOf(rgba, n);
  const wall = shrinkMask(grow(ink, W, H, EAR_CLOSE), W, H, EAR_CLOSE);
  const [x0, y0, x1, y1] = box;
  const inBox = (i) => {
    const x = i % W;
    const y = (i - x) / W;
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  };
  const start = seed[1] * W + seed[0];
  const inside = flood([start], (i) => inBox(i) && rgba[i * 4 + 3] > 20 && !wall[i], W, H);
  if (!inside[start]) throw new Error(`귀 씨앗 ${seed} 가 선 위나 상자 밖이에요`);
  // 귀 안에 갇힌 칸(귀 안쪽 선이 두른 곳): 상자 가장자리·몸 밖에서 선과 귀 안을 지나지 않고는 닿지 못하는, 귀 바로 옆의 빈 곳
  const edge = [];
  for (let i = 0; i < n; i++) {
    if (!inBox(i)) continue;
    const x = i % W;
    const y = (i - x) / W;
    if (x === x0 || x === x1 || y === y0 || y === y1 || rgba[i * 4 + 3] <= 20) edge.push(i);
  }
  const reach = flood(edge, (i) => inBox(i) && !wall[i] && !inside[i], W, H);
  const beside = grow(inside, W, H, 2 * EAR_CLOSE);
  const ear = new Uint8Array(n);
  for (let i = 0; i < n; i++) ear[i] = inside[i] || (beside[i] && inBox(i) && !wall[i] && !reach[i]) ? 1 : 0;
  // 둘레의 선(점선 틈을 닫은 선과 원래 선의 번진 가장자리)까지
  const rim = grow(ear, W, H, EAR_CLOSE + 2);
  const line = grow(ink, W, H, 1);
  for (let i = 0; i < n; i++) if (rim[i] && (wall[i] || line[i])) ear[i] = 1;
  return ear;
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

/** meta.json 에 더해 쓴다(다른 스크립트가 쓴 값은 둔다) */
function mergeMeta(path, add) {
  const old = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  const next = { ...old, ...add };
  writeFileSync(path, JSON.stringify(next, null, 2));
  return next;
}

/**
 * 몸처럼 칠한다: 두껍게 한 선(몫 0~1)은 몸 색을 LINE 만큼 어둡게 해 그린 곳 위에 그 몫만큼 겹치고, 그 밖의 그린 곳은 몸 색
 * (eyes 가 있으면 그곳은 눈 색).
 */
function paint(rgba, thick, c, eyes) {
  const n = thick.length;
  const dark = darken(c, LINE);
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    if (eyes?.[i]) {
      out.set([...EYE, 255], i * 4);
      continue;
    }
    const t = thick[i];
    const a = rgba[i * 4 + 3] / 255;
    const al = t + (1 - t) * a;
    if (!al) continue;
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round((t * dark[k] + (1 - t) * a * c[k]) / al);
    out[i * 4 + 3] = Math.round(al * 255);
  }
  return out;
}

/** 선 마스크(0/1)를 캐릭터 선 굵기로: 반지름은 charThick(그린 선 면적으로 정한다) */
function thickLine(mask, W, H) {
  const a = Float32Array.from(mask);
  const r = charThick([{ a, w: W, h: H }]);
  return { r, thick: thickenSoft(a, W, H, r) };
}

/** 누운 모습의 방향 → PSD 그룹 */
const LIE_VIEWS = [
  ["face", "lay_front"],
  ["back", "lay_back"],
];

/** 레이어 하나의 투명도(0~1, 레이어 불투명도를 곱해)를 레이어 자리(x0,y0)·크기와 함께 */
function alphaOf(l) {
  const { width: w, height: h, data } = l.imageData;
  const op = l.opacity ?? 1;
  const a = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = (data[i * 4 + 3] / 255) * op;
  return { x0: l.left ?? 0, y0: l.top ?? 0, w, h, a };
}

/** 원 모양으로 넓힌다. soft 면 반지름 r(소수도)의 가장자리 한 칸은 걸친 만큼(선, outline.mjs 의 thickenSoft), 아니면 정수 원판(눈). 레이어는 그만큼 커진다. */
function widen(p, r, soft) {
  const R = Math.ceil(r);
  const w = p.w + 2 * R;
  const h = p.h + 2 * R;
  const a = new Float32Array(w * h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) a[(y + R) * w + x + R] = p.a[y * p.w + x];
  if (soft) return { x0: p.x0 - R, y0: p.y0 - R, w, h, a: thickenSoft(a, w, h, r) };
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = a[y * w + x];
      if (!v) continue;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          if (dx * dx + dy * dy > r * r) continue;
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          if (out[Y * w + X] < v) out[Y * w + X] = v;
        }
    }
  return { x0: p.x0 - R, y0: p.y0 - R, w, h, a: out };
}

/** 그려진 범위(투명도 20/255 넘는 곳, PSD 좌표, 끝 포함) */
function boundsOf(ps) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (const p of ps)
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++)
        if (p.a[y * p.w + x] > 20 / 255) {
          x0 = Math.min(x0, p.x0 + x);
          y0 = Math.min(y0, p.y0 + y);
          x1 = Math.max(x1, p.x0 + x);
          y1 = Math.max(y1, p.y0 + y);
        }
  if (x1 < 0) throw new Error("빈 레이어예요");
  return { x0, y0, x1, y1 };
}

/**
 * 누운 모습 한 캐릭터·한 방향의 부위들(아래에서 위로): kind 는 fill(칠)·line(선)·eye(눈). char-sprites.mjs 의 partsOf 와 같은 규칙
 * (귀 그룹 ear_<캐릭터> 는 그 캐릭터의 것만, 숨긴 레이어는 빼고, 이름 끝의 "(bear,rabbit)" 은 그 캐릭터들에게만). 눈도 쌓인 차례대로
 * 그린다(귀가 눈 위에 오는 캐릭터가 있다).
 */
function lieParts(group, char, thick) {
  const parts = [];
  (function walk(ls) {
    for (const l of ls ?? []) {
      const name = l.name ?? "";
      const ear = name.match(/^ear_(\w+)$/);
      if (l.children) {
        if (ear ? ear[1] === char : !l.hidden) walk(l.children);
        continue;
      }
      if (!l.imageData?.width || l.hidden) continue;
      const only = name.match(/\(([^)]*)\)\s*$/);
      if (only && !only[1].split(",").map((s) => s.trim()).includes(char)) continue;
      const raw = alphaOf(l);
      const kind = /^eyes/.test(name) ? "eye" : /line/.test(name) ? "line" : "fill";
      parts.push({ name, kind, raw, p: kind === "eye" ? widen(raw, 1, false) : kind === "line" ? widen(raw, thick, true) : raw });
    }
  })(group.children);
  return parts;
}

/** 부위들을 아래에서 위로 겹쳐(미리 곱한 색) crop 만큼 잘라, 좌우로 뒤집은 PNG 로 */
function composeMirrored(layers, crop) {
  const w = crop.x1 - crop.x0;
  const h = crop.y1 - crop.y0;
  const acc = new Float32Array(w * h * 4);
  for (const { p, rgb } of layers)
    for (let y = 0; y < p.h; y++) {
      const Y = p.y0 + y - crop.y0;
      if (Y < 0 || Y >= h) continue;
      for (let x = 0; x < p.w; x++) {
        const a = p.a[y * p.w + x];
        if (!a) continue;
        const X = p.x0 + x - crop.x0;
        if (X < 0 || X >= w) continue;
        const o = (Y * w + X) * 4;
        for (let c = 0; c < 3; c++) acc[o + c] = (rgb[c] / 255) * a + acc[o + c] * (1 - a);
        acc[o + 3] = a + acc[o + 3] * (1 - a);
      }
    }
  const png = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const a = acc[s + 3];
      if (a <= 0) continue;
      const o = (y * w + (w - 1 - x)) * 4;
      for (let c = 0; c < 3; c++) png.data[o + c] = Math.round(Math.min(1, acc[s + c] / a) * 255);
      png.data[o + 3] = Math.round(a * 255);
    }
  return png;
}

/** PSD 점 → 좌우로 뒤집은 그림의 점(그림 px) */
const mirrored = (pt, crop) => [Math.round(crop.x1 - 1 - pt[0]), Math.round(pt[1] - crop.y0)];

/**
 * 누운 모습: 캐릭터(귀 그룹이 있는 것)마다 두 방향 × 옷장의 색. 머리 가운데와 반지름은 칠 레이어 head 의 범위로(화면이 머리
 * 가운데를 베개 위에 놓고 그 점을 축으로 돌리며, 말풍선을 머리 위에 띄운다), 기준점은 anchor_lay 의 가운데.
 */
function lie(file) {
  const psd = readPsd(readFileSync(file), { useImageData: true });
  const top = psd.children ?? [];
  const group = (name) => {
    const g = top.find((l) => l.name === name && l.children);
    if (!g) throw new Error(`그룹 ${name} 이 없어요`);
    return g;
  };
  // 선 굵기: 두 방향의 모든 선 레이어(모든 캐릭터의 귀까지)로 서 있는 그림과 같은 규칙(charThick)
  const lines = [];
  (function walk(ls) {
    for (const l of ls ?? []) {
      if (l.children) walk(l.children);
      else if (/line/.test(l.name ?? "") && l.imageData?.width) lines.push(alphaOf(l));
    }
  })(LIE_VIEWS.map(([, g]) => group(g)));
  const thick = charThick(lines);
  console.log(`선을 넓히는 반지름 ${thick.toFixed(2)}px`);
  const anchorLayer = top.find((l) => /^anchor_lay/.test(l.name ?? "") && l.imageData);
  if (!anchorLayer) throw new Error("기준점 레이어 anchor_lay 가 없어요");
  const ab = boundsOf([alphaOf(anchorLayer)]);
  const anchor = [(ab.x0 + ab.x1) / 2, (ab.y0 + ab.y1) / 2];
  const chars = [...new Set(group("lay_front").children.map((l) => l.name?.match(/^ear_(\w+)$/)?.[1]).filter(Boolean))];
  for (const char of chars) {
    const outDir = join("public/chars", char);
    mkdirSync(outDir, { recursive: true });
    const lieMeta = {};
    for (const [pose, groupName] of LIE_VIEWS) {
      const parts = lieParts(group(groupName), char, thick);
      const headPart = parts.find((q) => q.kind === "fill" && q.name === "head");
      if (!headPart) throw new Error(`${groupName} 에 칠 레이어 head 가 없어요`);
      const b = boundsOf(parts.map((q) => q.raw));
      const pad = Math.ceil(thick) + 4;
      const crop = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + 1 + pad, y1: b.y1 + 1 + pad };
      for (const [key, col] of Object.entries(COLORS)) {
        const fill = hex(col.base);
        const line = darken(fill, LINE);
        const layers = parts.map((q) => ({ p: q.p, rgb: q.kind === "eye" ? EYE : q.kind === "line" ? line : fill }));
        writeFileSync(join(outDir, `lie-${pose}-${key}.png`), PNG.sync.write(composeMirrored(layers, crop)));
      }
      const hb = boundsOf([headPart.raw]);
      lieMeta[pose] = {
        w: crop.x1 - crop.x0,
        h: crop.y1 - crop.y0,
        head: mirrored([(hb.x0 + hb.x1) / 2, (hb.y0 + hb.y1) / 2], crop),
        headR: Math.round(Math.max(hb.x1 - hb.x0 + 1, hb.y1 - hb.y0 + 1) / 2),
        anchor: mirrored(anchor, crop),
      };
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
    const { thick, r } = thickLine(inkOf(rgba, W * H), W, H);
    const b = bbox(rgba, W, H);
    const pad = Math.ceil(r) + 4;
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
/**
 * 방향마다 기준점 레이어: 서 있는 모습은 head_anchor_stand…(없으면 head_anchor_1 처럼 sleep 아닌 것), 누운 모습은 누운 PSD 와 같은 anchor_lay
 * (다른 누운 그림에 그린 것은 head_anchor_sleep…: 그 기준점은 지금 누운 그림에 맞지 않아 src/life/sprite.tsx 의 WEAR_ART 처럼 옮겨 쓴다)
 */
const ANCHORS = {
  se: [/^head_anchor_stand/, /^anchor_stand/, /^head_anchor(?!_sleep)/],
  ne: [/^head_anchor_stand/, /^anchor_stand/, /^head_anchor(?!_sleep)/],
  "lie-face": [/^anchor_lay/, /^head_anchor_sleep/],
  "lie-back": [/^anchor_lay/, /^head_anchor_sleep/],
};

/**
 * 쓰는 것(모자·망토·안경): 그린 색 그대로(사용자가 칠한 테두리만 OUTLINE 만큼 어둡게, scripts/outline.mjs), 방향마다 한 장과 기준점.
 * noInk 면 검은 선(과 그 가장자리 1px)을 비운다.
 * fit(몸 PSD 들)을 주면 FRONT_EARS 에 적은 방향은 캐릭터마다 가까운 귀만큼 판 그림을 따로(크기·기준점은 같게) 만든다.
 * dots 는 [방향, x, y, r]: 그 방향 그림에 눈 색 점을 더한다.
 */
function wear(file, folder, pairs, { noInk = false, fit = [], dots = [], keep = false } = {}) {
  const { W, H, canvas } = open(file);
  const bodies = fit.map(open);
  for (const b of bodies) if (b.W !== W || b.H !== H) throw new Error("--fit 의 PSD 는 그림 PSD 와 캔버스 크기가 같아야 해요");
  const bodyLayer = (name) => {
    for (const b of bodies) {
      try {
        return b.canvas(name);
      } catch {
        // 다음 PSD 에서
      }
    }
    throw new Error(`몸 레이어 ${name} 가 --fit 의 PSD 에 없어요`);
  };
  const outDir = join("public", folder);
  mkdirSync(outDir, { recursive: true });
  const meta = {};
  for (const [view, layer] of pairs) {
    const base = view.replace(/-(under|over)$/, "");
    if (!VIEWS.includes(base)) throw new Error(`모르는 방향이에요: ${view}`);
    const rgba = canvas(layer);
    if (noInk) {
      const edge = dilate(inkOf(rgba, W * H), W, H, 1);
      for (let i = 0; i < W * H; i++) if (edge[i]) rgba[i * 4 + 3] = 0;
    }
    darkenOutlines(rgba, W, H);
    console.log(`${view}: 테두리`, JSON.stringify(thickenOutlines(rgba, W, H)));
    for (const [v, cx, cy, r] of dots) {
      if (v !== view) continue;
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r && x >= 0 && y >= 0 && x < W && y < H) rgba.set([...EYE, 255], (y * W + x) * 4);
    }
    const b = bbox(rgba, W, H);
    const pad = 4;
    const crop = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
    const ears = bodies.length ? FRONT_EARS[view] : undefined;
    if (ears)
      for (const char of FIT_CHARS) {
        const out = rgba.slice();
        if (ears[char]) {
          const cut = frontEar(bodyLayer(ears[char].layer), W, H, ears[char]);
          for (let i = 0; i < W * H; i++) if (cut[i]) out[i * 4 + 3] = 0;
        }
        writeFileSync(join(outDir, `${view}-${char}.png`), PNG.sync.write(shrink(out, W, crop, K)));
      }
    else writeFileSync(join(outDir, `${view}.png`), PNG.sync.write(shrink(rgba, W, crop, K)));
    let point = null;
    for (const re of ANCHORS[base]) {
      try {
        point = anchorOf(canvas(re), W, H);
        break;
      } catch {
        // 다음 이름으로
      }
    }
    if (!point) throw new Error(`${view} 의 기준점 레이어가 없어요`);
    meta[view] = { w: Math.round((crop.x1 - crop.x0) * K), h: Math.round((crop.y1 - crop.y0) * K), anchor: toSprite(point, crop), ...(ears ? { byChar: true } : {}) };
  }
  // --keep: 이번에 뽑지 않은 방향(새 그림이 없는 누운 모습)은 meta.json 의 것을 그대로 둔다
  const metaPath = join(outDir, "meta.json");
  const kept = keep && existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, "utf8")) : {};
  const drawn = new Set(Object.keys(meta).map((v) => v.replace(/-(under|over)$/, "")));
  for (const v of Object.keys(kept)) if (drawn.has(v.replace(/-(under|over)$/, ""))) delete kept[v];
  writeFileSync(metaPath, JSON.stringify({ ...kept, ...meta }, null, 2));
  console.log(folder, JSON.stringify(meta));
}

const [mode, file, folder, ...rest] = process.argv.slice(2);
const pairs = rest.filter((r) => !r.startsWith("--")).map((r) => [r.slice(0, r.indexOf("=")), r.slice(r.indexOf("=") + 1)]);
const option = (name) => rest.filter((r) => r.startsWith(`--${name}=`)).map((r) => r.slice(name.length + 3));
const fit = option("fit").flatMap((v) => v.split(","));
const dots = option("dot").map((v) => {
  const [view, at] = v.split(":");
  const [x, y, r] = at.split(",").map(Number);
  if (![x, y, r].every(Number.isFinite)) throw new Error(`--dot=${v} 는 <방향>:<x>,<y>,<r> 이어야 해요`);
  return [view, x, y, r];
});
if (mode === "lie" && file) lie(file);
else if (mode === "ears" && file) ears(file);
else if (mode === "wear" && file && folder && pairs.length) wear(file, folder, pairs, { noInk: rest.includes("--no-ink"), keep: rest.includes("--keep"), fit, dots });
else {
  console.error("node scripts/char-poses.mjs lie <누워용.psd>\nnode scripts/char-poses.mjs ears <모자위귀.psd>\nnode scripts/char-poses.mjs wear <그림.psd> <폴더> [--no-ink] [--fit=<몸.psd>,…] [--dot=<방향>:<x>,<y>,<r>] <방향>=<레이어> …");
  process.exit(1);
}
