// 모자를 쓴 사람의 귀: 모자 그림 위에 한 장 더 얹는 귀 그림을 PSD 에서 뽑는다.
// 모자는 머리 전체를 덮어서 귀까지 가린다. 귀는 모자를 뚫고 나와야 하니, 귀만 오려 모자 위에 다시 그린다.
// 먼 귀(머리 실루엣 밖으로 솟은 귀)와 가까운 귀(머리 앞에 붙어 누운 귀) 모두, 서 있는 두 방향과 누운 두 방향에서.
//
//   node --experimental-strip-types scripts/char-ears.mjs <고양이.psd> <곰토끼.psd> <누워용.psd> [--preview <폴더> <모자.psd>]
//   → public/chars/{bear,rabbit,cat}/{se,ne,lie-face,lie-back}-ears-<색>.png
//     (몸 그림과 같은 자리·크기라 몸 그림 위에 (0,0) 으로 겹친다)
//   --preview: 귀를 짚은 자리(밑동 선·씨앗·울타리)와 모자를 쓴 모습을 PSD 크기로 찍는다(점검용)
//
// 귀 하나는 씨앗(귀 안의 점)과 밑동(귀가 머리에 붙는 줄)으로 짚는다. 씨앗에서 선에 막힐 때까지 칠한 곳이 귀의 몸이고,
// 그 둘레의 선과 밑동에 새로 그은 선이 귀의 선이다. 귀 둘레가 점선이면 칠한 것이 새어 나가니 울타리(다각형)를 둔다.
// 몸 그림과 같은 비율 K, 같은 선 굵기·색(몸 색을 LINE 만큼 어둡게), 같은 자르기(그려진 범위 + 여유)로 만든다.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { initializeCanvas, readPsd } from "ag-psd";
import { PNG } from "pngjs";
import { COLORS } from "../shared/look.ts";

/** PSD 1px → 그림 K px(몸 그림과 같다) */
const K = 300 / 881;
/** 선을 두껍게 하는 반지름(몸 그림과 같다) */
const THICK = 2;
/** 그려진 범위 둘레의 여유(몸 그림과 같다) */
const PAD = THICK + 4;
/** 선 색: 몸 색을 LINE 만큼 어둡게 */
const LINE = Number(process.env.LINE ?? 0.35);
/** 밑동에 긋는 선의 반지름(PSD px): 원래 선(약 9px)을 THICK 만큼 넓힌 굵기의 반 */
const BASE_R = 6.5;
/** 귀의 몸에서 이만큼 안에 있는 선이 귀의 선이다(PSD px, 선 굵기보다 조금 넓게) */
const NEAR = 15;

/**
 * 귀 짚기(PSD px). 서 있는 그림: se 는 5시(앞모습), ne 는 1시(뒷모습). 누운 그림: lie-face 는 얼굴, lie-back 은 뒤통수.
 * seeds: 귀 안의 점(선으로 갈린 귀는 여럿). base: 귀가 머리에 붙는 줄, 또는 그런 줄 여럿(선을 긋는다).
 * fence: 점선 둘레 밖의 울타리(다각형). 씨앗이 없는 귀는 칠할 곳이 없을 만큼 얇아, 울타리 안의 선만 귀로 쓴다.
 * 먼 귀(머리 실루엣 밖으로 솟은 귀)의 밑동은 머리 둘레, 가까운 귀(머리 앞에 누운 귀)의 밑동은 귀가 머리에 붙은 열린 쪽이다.
 */
const EARS = {
  cat: {
    se: [
      { seeds: [[560, 195]], base: [[488, 217], [530, 220], [570, 229], [610, 243], [648, 263], [686, 292]] },
      {
        seeds: [[300, 350]],
        base: [[456, 302], [447, 330], [432, 360], [410, 378], [385, 388], [368, 405], [362, 440], [352, 470], [334, 490], [313, 499]],
      },
    ],
    ne: [
      { seeds: [[350, 200]], base: [[298, 313], [330, 316], [370, 297], [405, 284], [440, 268], [470, 252], [490, 240]] },
      {
        seeds: [[610, 390]],
        base: [[612, 491], [645, 495], [682, 494]],
        fence: [[540, 288], [560, 280], [620, 283], [675, 295], [712, 318], [714, 400], [714, 478], [690, 502], [620, 502], [565, 492], [525, 470], [505, 440], [502, 385], [512, 340], [528, 305]],
      },
    ],
    "lie-face": [
      { seeds: [[550, 240]], base: [[478, 262], [540, 262], [580, 273], [606, 290]] },
      { seeds: [[850, 465], [795, 560]], base: [[729, 395], [755, 430], [766, 458], [770, 490], [770, 520], [765, 550], [760, 580], [762, 603]] },
    ],
    "lie-back": [
      { seeds: [[130, 525], [200, 585]], base: [[234, 431], [225, 480], [227, 530], [234, 562], [262, 590], [278, 615], [275, 638]] },
      {
        seeds: [[450, 760], [545, 712]],
        base: [[372, 700], [360, 676], [358, 655], [372, 640], [393, 650], [430, 660], [470, 665], [520, 665], [562, 666], [582, 676], [584, 695]],
      },
    ],
  },
  bear: {
    se: [
      { seeds: [[650, 200]], base: [[483, 218], [530, 221], [570, 229], [610, 245], [650, 265], [688, 292]] },
      {
        seeds: [[310, 420], [390, 420]],
        base: [
          [[409, 284], [432, 290], [455, 300], [466, 318], [462, 335], [450, 370], [430, 410], [405, 445], [375, 475], [345, 495], [322, 500]],
          [[297, 344], [303, 334], [311, 327]],
        ],
      },
    ],
    ne: [
      { seeds: [[380, 230]], base: [[298, 312], [325, 316], [370, 298], [400, 284], [440, 262], [478, 236], [494, 236]] },
      {
        seeds: [[610, 400]],
        base: [[603, 497], [640, 502], [672, 499]],
        fence: [[548, 282], [620, 278], [680, 295], [712, 340], [716, 450], [706, 488], [680, 507], [600, 506], [555, 485], [515, 445], [505, 390], [510, 340], [530, 300]],
      },
    ],
    "lie-face": [
      // 위쪽 귀는 옆에서 본 얇은 귀라 칠할 곳 없이 선 두 줄이다
      { seeds: [], base: [], fence: [[495, 248], [530, 238], [570, 238], [612, 252], [642, 290], [628, 308], [600, 292], [560, 276], [500, 272]] },
      { seeds: [[810, 500]], base: [[729, 394], [745, 420], [760, 450], [768, 488], [766, 520], [760, 548], [754, 575], [752, 595], [757, 607]] },
    ],
    "lie-back": [
      {
        seeds: [[180, 500]],
        base: [
          [[234, 431], [226, 470], [228, 505], [240, 537], [242, 568]],
          [[150, 548], [185, 566], [215, 569], [242, 568]],
        ],
      },
      {
        seeds: [[470, 740], [540, 720]],
        base: [[363, 703], [356, 678], [358, 656], [372, 644], [392, 650], [425, 661], [460, 668], [505, 672], [540, 662], [565, 654], [588, 662], [598, 684]],
      },
    ],
  },
  rabbit: {
    se: [
      { seeds: [[590, 150]], base: [[497, 222], [540, 224], [585, 236], [630, 254], [668, 280], [692, 296]] },
      {
        seeds: [[320, 300], [435, 300]],
        base: [[467, 318], [455, 345], [430, 375], [400, 400], [375, 420], [360, 430]],
        fence: [[265, 290], [300, 170], [350, 135], [400, 160], [440, 220], [475, 310], [470, 330], [360, 440], [350, 488], [300, 490], [275, 470], [262, 430], [262, 310]],
      },
    ],
    ne: [
      { seeds: [[400, 150]], base: [[303, 312], [330, 314], [372, 292], [392, 280], [430, 262], [460, 250], [493, 240]] },
      {
        seeds: [[610, 330]],
        base: [[628, 488], [650, 490], [670, 486]],
        fence: [[545, 222], [600, 148], [660, 150], [712, 220], [714, 460], [700, 485], [670, 496], [600, 496], [550, 476], [515, 445], [505, 385], [510, 300], [525, 250]],
      },
    ],
    "lie-face": [
      { seeds: [[560, 252], [720, 230]], base: [[497, 260], [560, 271], [620, 295], [660, 322], [692, 346]] },
      { seeds: [[830, 440], [880, 445]], base: [[729, 384], [745, 410], [758, 440], [765, 465], [770, 490], [766, 515], [758, 545], [754, 575], [757, 600]] },
    ],
    "lie-back": [
      { seeds: [[100, 570], [180, 650]], base: [[226, 446], [222, 480], [222, 515], [232, 543], [252, 556], [270, 572], [283, 602], [279, 626], [268, 648]] },
      {
        seeds: [[300, 800], [460, 760]],
        base: [[365, 643], [400, 666], [428, 680], [460, 686], [505, 677], [548, 666], [565, 672], [580, 690], [580, 700]],
      },
    ],
  },
};

/** 그림마다 쓰는 PSD 와 레이어 */
const STAND = {
  cat: { psd: 0, se: "고냥이 5시", ne: "거냥이 1시" },
  bear: { psd: 1, se: "곰5", ne: "곰2" },
  rabbit: { psd: 1, se: "토끼5", ne: "토끼2" },
};
const LIE = { cat: "고냥", bear: "곰", rabbit: "토끼" };
const LIE_LAYER = { "lie-face": "눕2", "lie-back": "눕" };
/** 모자 PSD 의 레이어(점검 화면에서만) */
const HAT_LAYER = { se: "stand", ne: "stand2", "lie-face": "sleep2", "lie-back": "sleep1" };

const darken = (rgb, k) => rgb.map((v) => Math.round(v * (1 - k)));
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

initializeCanvas(
  () => {
    throw new Error("캔버스는 쓰지 않는다");
  },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
);

/** PSD 를 열어 레이어를 캔버스 크기의 RGBA 로 꺼내는 함수를 돌려준다(레이어의 자리·불투명도 반영) */
function open(file) {
  const psd = readPsd(readFileSync(file), { useImageData: true });
  const all = [];
  (function walk(ls) {
    for (const l of ls ?? []) {
      all.push(l);
      if (l.children) walk(l.children);
    }
  })(psd.children);
  const W = psd.width;
  const H = psd.height;
  const canvas = (name) => {
    const l = all.find((a) => a.name === name);
    if (!l?.imageData) throw new Error(`레이어 ${name} 가 없어요`);
    const out = new Uint8ClampedArray(W * H * 4);
    const { width: w, height: h, data } = l.imageData;
    const op = l.opacity ?? 1;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const X = x + (l.left ?? 0);
        const Y = y + (l.top ?? 0);
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const i = (y * w + x) * 4;
        const o = (Y * W + X) * 4;
        out[o] = data[i];
        out[o + 1] = data[i + 1];
        out[o + 2] = data[i + 2];
        out[o + 3] = Math.round(data[i + 3] * op);
      }
    return out;
  };
  return { W, H, canvas };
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
  return { x0, y0, x1, y1 };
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

/** crop 을 비율 K 로 줄인다(넓이 평균, 투명도를 곱해 섞기 - 몸 그림과 같은 방법) */
function shrink(rgba, W, crop) {
  const ow = Math.round((crop.x1 - crop.x0) * K);
  const oh = Math.round((crop.y1 - crop.y0) * K);
  const out = new PNG({ width: ow, height: oh });
  const step = 1 / K;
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

/** 꺾은선에서 r 안의 점 */
function stroke(points, W, H, r) {
  const out = new Uint8Array(W * H);
  for (let s = 0; s + 1 < points.length; s++) {
    const [ax, ay] = points[s];
    const [bx, by] = points[s + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= Math.min(H - 1, Math.ceil(Math.max(ay, by) + r)); y++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(W - 1, Math.ceil(Math.max(ax, bx) + r)); x++) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
        const ex = ax + t * dx - x;
        const ey = ay + t * dy - y;
        if (ex * ex + ey * ey <= r * r) out[y * W + x] = 1;
      }
  }
  return out;
}

/** 밑동: 꺾은선 하나 또는 여럿 */
const lines = (base) => (base.length && Array.isArray(base[0][0]) ? base : base.length ? [base] : []);

/** 다각형 안(짝수-홀수 규칙) */
function inPolygon(x, y, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** 선(어두운 잉크) 마스크: 몸 그림과 같은 기준 */
function inkMask(rgba, n) {
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    ink[i] = rgba[o + 3] > 40 && rgba[o] < 90 && rgba[o + 1] < 90 && rgba[o + 2] < 90 ? 1 : 0;
  }
  return ink;
}

/** 몸 전체(점검 화면): 넓힌 선과 칠한 곳 */
function bodyMasks(rgba, W, H) {
  const n = W * H;
  const line = dilate(inkMask(rgba, n), W, H, THICK);
  const fill = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (!line[i] && rgba[i * 4 + 3]) fill[i] = 1;
  return { fill, line };
}

/**
 * 한 그림의 귀: 몸(칠한 곳) 마스크와 선 마스크.
 * 씨앗에서 투명하지 않고 선·밑동·울타리 밖이 아닌 곳으로 칠해 나가고, 그 둘레 NEAR 안의 선과 밑동 선을 귀의 선으로 한다.
 */
function earMasks(rgba, W, H, ears) {
  const n = W * H;
  const thick = dilate(inkMask(rgba, n), W, H, THICK);
  const fill = new Uint8Array(n);
  const line = new Uint8Array(n);
  for (const ear of ears) {
    const base = new Uint8Array(n);
    for (const line of lines(ear.base)) {
      const one = stroke(line, W, H, BASE_R);
      for (let i = 0; i < n; i++) if (one[i]) base[i] = 1;
    }
    const fenced = (i) => ear.fence && !inPolygon(i % W, Math.floor(i / W), ear.fence);
    const region = new Uint8Array(n);
    const stack = [];
    for (const [sx, sy] of ear.seeds) {
      const s = sy * W + sx;
      if (thick[s] || base[s] || !rgba[s * 4 + 3]) throw new Error(`씨앗 (${sx},${sy}) 이 선 위나 그림 밖이에요`);
      region[s] = 1;
      stack.push(s);
    }
    while (stack.length) {
      const i = stack.pop();
      const x = i % W;
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (j < 0 || j >= n || region[j]) continue;
        if ((j === i - 1 && x === 0) || (j === i + 1 && x === W - 1)) continue;
        if (thick[j] || base[j] || !rgba[j * 4 + 3] || fenced(j)) continue;
        region[j] = 1;
        stack.push(j);
      }
    }
    if (!ear.seeds.length) {
      // 칠할 곳 없이 얇은 귀: 울타리 안의 선이 귀다
      for (let i = 0; i < n; i++) if (thick[i] && !fenced(i)) line[i] = 1;
      continue;
    }
    const near = dilate(region, W, H, NEAR);
    for (let i = 0; i < n; i++) {
      if (region[i]) fill[i] = 1;
      else if (near[i] && (thick[i] || (base[i] && (rgba[i * 4 + 3] || thick[i]))) && !fenced(i)) line[i] = 1;
    }
  }
  for (let i = 0; i < n; i++) if (line[i]) fill[i] = 0;
  return { fill, line };
}

/** 귀 그림 한 장(PSD 크기 RGBA): 몸은 그 색(원래 투명도), 선은 몸 색을 어둡게 */
function paint(rgba, masks, color, W, H) {
  const c = hex(color);
  const dark = darken(c, LINE);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    if (masks.line[i]) out.set([...dark, 255], i * 4);
    else if (masks.fill[i]) out.set([...c, rgba[i * 4 + 3]], i * 4);
  }
  return out;
}

/** 점검 화면: 몸 + 모자 + 귀 그림(PSD 크기), 귀 짚은 자리(ears)를 덧그린다 */
function preview(file, body, hat, overlay, ears, W, H) {
  const png = new PNG({ width: W, height: H });
  const put = (src, i) => {
    const a = src[i * 4 + 3] / 255;
    if (!a) return;
    for (let c = 0; c < 3; c++) png.data[i * 4 + c] = Math.round(src[i * 4 + c] * a + png.data[i * 4 + c] * (1 - a));
  };
  for (let i = 0; i < W * H; i++) {
    png.data.set([205, 210, 214, 255], i * 4);
    put(body, i);
    if (hat) put(hat, i);
    put(overlay, i);
  }
  const dot = (x, y, r, rgb) => {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const X = Math.round(x + dx);
        const Y = Math.round(y + dy);
        if (X >= 0 && Y >= 0 && X < W && Y < H && dx * dx + dy * dy <= r * r) png.data.set([...rgb, 255], (Y * W + X) * 4);
      }
  };
  const poly = (pts, rgb, closed) => {
    const list = closed ? [...pts, pts[0]] : pts;
    for (let s = 0; s + 1 < list.length; s++) {
      const [ax, ay] = list[s];
      const [bx, by] = list[s + 1];
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay));
      for (let t = 0; t <= steps; t++) dot(ax + ((bx - ax) * t) / steps, ay + ((by - ay) * t) / steps, 1, rgb);
    }
  };
  for (const ear of ears) {
    if (ear.fence) poly(ear.fence, [255, 160, 0], true);
    for (const line of lines(ear.base)) poly(line, [230, 0, 200], false);
    for (const [x, y] of ear.seeds) dot(x, y, 5, [0, 90, 255]);
  }
  writeFileSync(file, PNG.sync.write(png));
}

const args = process.argv.slice(2);
const pv = args.indexOf("--preview");
const [catPsd, btPsd, liePsd] = args;
if (!catPsd || !btPsd || !liePsd) {
  console.error("node --experimental-strip-types scripts/char-ears.mjs <고양이.psd> <곰토끼.psd> <누워용.psd> [--preview <폴더> <모자.psd>]");
  process.exit(1);
}
const previewDir = pv >= 0 ? args[pv + 1] : null;
const hatPsd = pv >= 0 && args[pv + 2] ? open(args[pv + 2]) : null;
const psds = [open(catPsd), open(btPsd)];
const lie = open(liePsd);
const PREVIEW_COLOR = "color_palesky";

for (const [char, views] of Object.entries(EARS)) {
  const outDir = join("public/chars", char);
  mkdirSync(outDir, { recursive: true });
  const meta = existsSync(join(outDir, "meta.json")) ? JSON.parse(readFileSync(join(outDir, "meta.json"), "utf8")) : {};
  for (const [view, ears] of Object.entries(views)) {
    const { W, H, canvas } = view.startsWith("lie") ? lie : psds[STAND[char].psd];
    const rgba = view.startsWith("lie") ? canvas(`${LIE[char]}${LIE_LAYER[view]}`) : canvas(STAND[char][view]);
    const b = bbox(rgba, W, H);
    const crop = { x0: b.x0 - PAD, y0: b.y0 - PAD, x1: b.x1 + PAD, y1: b.y1 + PAD };
    // 몸 그림과 같은 크기인지(같은 자리에 겹치니 어긋나면 안 된다)
    const want = view.startsWith("lie") ? meta.lie?.[view.slice(4)] : meta[view];
    const w = Math.round((crop.x1 - crop.x0) * K);
    const h = Math.round((crop.y1 - crop.y0) * K);
    if (want && (want.w !== w || want.h !== h)) throw new Error(`${char} ${view}: 귀 그림 ${w}×${h} 이 몸 그림 ${want.w}×${want.h} 과 달라요`);
    const masks = earMasks(rgba, W, H, ears);
    for (const [key, col] of Object.entries(COLORS)) {
      writeFileSync(join(outDir, `${view}-ears-${key}.png`), PNG.sync.write(shrink(paint(rgba, masks, col.base, W, H), W, crop)));
    }
    if (previewDir) {
      mkdirSync(previewDir, { recursive: true });
      const color = COLORS[PREVIEW_COLOR].base;
      const hat = hatPsd ? hatPsd.canvas(HAT_LAYER[view]) : null;
      preview(join(previewDir, `${char}-${view}.png`), paint(rgba, bodyMasks(rgba, W, H), color, W, H), hat, paint(rgba, masks, color, W, H), ears, W, H);
    }
    console.log(char, view, `${w}×${h}`, "귀", ears.length);
  }
}
