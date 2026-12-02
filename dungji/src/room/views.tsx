// 창밖 풍경: 창유리(벽 좌표의 사각형) 안에 그 블라썸이 고른 바깥 풍경을 시각에 맞춰 그린다.
// 바깥도 방과 같은 카메라(비스듬히 내려다보는 아이소메트릭)로 그린다: 벽과 나란한 강둑·도로·상가는 벽처럼 비스듬하고, 건물은
// 방의 가구처럼 지붕과 두 면이 보이며, 멀수록 창 위쪽으로 물러난다. 높은 층(강·빌딩·해변)은 작은 축척으로 넓게 내려다보고,
// 낮은 층(논·산·도로)은 큰 축척으로 가까이 본다.
// 시각은 색으로 말한다: 먼 것일수록 그 시각의 대기색(haze)에 묻히고, 새벽은 보랏빛, 노을은 주홍빛, 밤은 어둡게 덮는다.
// 밤에 켜진 창·가로등·차 불빛은 덮지 않는다. 같은 풍경은 늘 같은 모양이다(정해진 씨앗의 난수).

import type { ReactNode } from "react";
import { OUTLOOKS, type Outlook } from "../../shared/outlook";
import type { Phase } from "../lib/time";
import { TH, TW, UH } from "./iso";

export type ViewKind = Outlook;

export const VIEWS: { kind: ViewKind; name: string; high: boolean }[] = OUTLOOKS.map((o) => ({ kind: o.key, name: o.name, high: o.high }));

// ── 색 ──────────────────────────────────────────────────────────

const rgb = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const hex = (v: number[]) => "#" + v.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
export function mix(a: string, b: string, t: number) {
  const p = rgb(a);
  const q = rgb(b);
  return hex(p.map((v, i) => v + (q[i] - v) * t));
}

interface Pal {
  sky: [string, string, string];
  haze: string;
  /** 시각의 빛: 이 색으로 t 만큼 덮는다 */
  tint: string;
  tintA: number;
  night: boolean;
  sun?: { x: number; y: number; r: number; c: string; glow: string };
}

const PAL: Record<Phase, Pal> = {
  dawn: { sky: ["#8E9BD3", "#D3C4E4", "#F8D3CB"], haze: "#D8D2EC", tint: "#A99BD0", tintA: 0.2, night: false, sun: { x: 300, y: 0, r: 9, c: "#FFF1DE", glow: "#FFD9D2" } },
  day: { sky: ["#7EBFE8", "#B5DDF2", "#E4F3F8"], haze: "#D3E7F1", tint: "#FFFFFF", tintA: 0, night: false },
  dusk: { sky: ["#5E6AA8", "#D98FA0", "#FDC184"], haze: "#EFBDA6", tint: "#E0866A", tintA: 0.2, night: false, sun: { x: 92, y: 0, r: 14, c: "#FFE3A8", glow: "#FFB27A" } },
  night: { sky: ["#0C1230", "#18234A", "#2C3866"], haze: "#2A3560", tint: "#111836", tintA: 0.68, night: true },
};

/** 그 시각의 빛을 입힌 색: depth 0 은 가까이, 1 은 지평선(대기색에 묻힌다) */
function toner(p: Pal) {
  return (c: string, depth = 0) => {
    const far = depth > 0 ? mix(c, p.haze, Math.min(1, depth) * (p.night ? 0.35 : 0.72)) : c;
    return p.tintA ? mix(far, p.tint, p.tintA) : far;
  };
}

// ── 난수 ────────────────────────────────────────────────────────

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 바깥 세상: 방과 같은 아이소메트릭 ──────────────────────────────
// 바깥 좌표 (X, D, Z): X 는 벽을 따라(오른쪽 벽이면 벽처럼 화면 오른쪽 아래로), D 는 벽에서 바깥으로 멀어지는 쪽(화면 오른쪽 위),
// Z 는 위. 방의 투영(shared/iso 의 칸 너비 2 : 높이 1)과 같아 벽과 나란한 것(강둑·도로·상가 줄)은 벽처럼 비스듬하고, 멀어질수록
// 창 위쪽으로 물러난다. 바깥은 방보다 작은 축척(k: 바깥 1 = 화면 k)이라 멀리 내려다보는 느낌이다. 왼쪽 벽 창은 같은 세상을
// 좌우로 뒤집어 본다(windowPane). 그리는 판의 (0, 0) 이 유리 가운데이고, 반지름 R(화면 단위) 안을 채운다.

type V3 = readonly [number, number, number?];

interface World {
  p: Pal;
  t: (c: string, depth?: number) => string;
  r: () => number;
  k: number;
  R: number;
  id: string;
  els: ReactNode[];
  P: (X: number, D: number, Z?: number) => [number, number];
  /** D 줄에서 보이는 X 범위(화면 가로 ±R) */
  span: (D: number, pad?: number) => [number, number];
  /** D 가 화면 세로로 보이는 범위에 드는지(높이 Z 까지 감안) */
  seen: (D: number, Z?: number) => boolean;
  /** 먼 정도(0 가까이 ~ 1 대기에 묻힘) */
  hz: (D: number) => number;
}

function world(id: string, phase: Phase, seed: number, R: number, k: number, X0: number, D0: number, oy: number, near: number, far: number): World {
  const p = { ...PAL[phase] };
  const P = (X: number, D: number, Z = 0): [number, number] => [(X - X0 + (D - D0)) * k, ((X - X0 - (D - D0)) * k) / 2 - Z * k + oy];
  return {
    p,
    t: toner(p),
    r: rng(seed),
    k,
    R,
    id,
    els: [],
    P,
    span: (D, pad = 0) => [X0 - (D - D0) - R / k - pad, X0 - (D - D0) + R / k + pad],
    seen: (D, Z = 0) => {
      const y = -(D - D0) * k - Z * k + oy;
      return y < R * 1.7 && y > -R * 1.7;
    },
    hz: (D) => Math.max(0, Math.min(1, (D - near) / (far - near))),
  };
}

const f2 = (n: number) => n.toFixed(2);
const ptsOf = (w: World, list: V3[]) => list.map(([X, D, Z]) => w.P(X, D, Z ?? 0).map(f2).join(",")).join(" ");

function poly(w: World, list: V3[], fill: string, opacity?: number) {
  w.els.push(<polygon key={w.els.length} points={ptsOf(w, list)} fill={fill} opacity={opacity} />);
}
function line(w: World, list: V3[], stroke: string, width: number, opacity?: number, dash?: string) {
  w.els.push(<polyline key={w.els.length} points={ptsOf(w, list)} fill="none" stroke={stroke} strokeWidth={width} opacity={opacity} strokeDasharray={dash} strokeLinecap="round" />);
}
/** 땅 위의 둥근 것(그림자·파라솔·나무 그늘): 반지름 rad 의 원이 납작한 타원으로 */
function disc(w: World, X: number, D: number, Z: number, rad: number, fill: string, opacity?: number) {
  const [x, y] = w.P(X, D, Z);
  const rx = rad * w.k * 1.414;
  w.els.push(<ellipse key={w.els.length} cx={f2(x)} cy={f2(y)} rx={f2(rx)} ry={f2(rx / 2)} fill={fill} opacity={opacity} />);
}
/** 둥근 나무 꼭대기(공 모양) */
function crown(w: World, X: number, D: number, Z: number, rad: number, fill: string, light?: string) {
  const [x, y] = w.P(X, D, Z + rad);
  const r = rad * w.k * 1.25;
  w.els.push(<circle key={w.els.length} cx={f2(x)} cy={f2(y)} r={f2(r)} fill={fill} />);
  if (light) w.els.push(<circle key={w.els.length} cx={f2(x - r * 0.3)} cy={f2(y - r * 0.32)} r={f2(r * 0.5)} fill={light} />);
}
/** 나무 한 그루: 땅 그림자, 줄기, 둥근 잎 */
function tree(w: World, X: number, D: number, size: number, leaf: string, depth = 0) {
  const { t, p } = w;
  if (!p.night) disc(w, X + size * 0.5, D - size * 0.2, 0, size * 0.9, "#1C2A18", 0.22);
  poly(w, [[X - size * 0.08, D, 0], [X + size * 0.08, D, 0], [X + size * 0.08, D, size * 1.1], [X - size * 0.08, D, size * 1.1]], t("#6E5140", depth));
  crown(w, X, D, size * 0.9, size * 0.75, t(leaf, depth), t(mix(leaf, "#FFFFFF", 0.22), depth));
}

interface BoxPaint {
  /** 방 쪽을 보는 앞면, 오른쪽(X+) 옆면, 지붕 */
  near: string;
  side: string;
  top: string;
}
function paintOf(w: World, base: string, depth: number): BoxPaint {
  return { near: w.t(base, depth), side: w.t(mix(base, "#2A3038", 0.3), depth), top: w.t(mix(base, "#FFFFFF", 0.25), depth) };
}
/** 상자: 보이는 세 면(오른쪽 옆면 X+w, 앞면 D, 지붕 Z+h) */
function box(w: World, X: number, D: number, Z: number, bw: number, bd: number, bh: number, c: BoxPaint) {
  poly(w, [[X + bw, D, Z], [X + bw, D + bd, Z], [X + bw, D + bd, Z + bh], [X + bw, D, Z + bh]], c.side);
  poly(w, [[X, D, Z], [X + bw, D, Z], [X + bw, D, Z + bh], [X, D, Z + bh]], c.near);
  poly(w, [[X, D, Z + bh], [X + bw, D, Z + bh], [X + bw, D + bd, Z + bh], [X, D + bd, Z + bh]], c.top);
}
/** 맞배지붕 집: 벽 상자 위에 앞쪽 지붕 면과 오른쪽 박공 */
function house(w: World, X: number, D: number, bw: number, bd: number, bh: number, wall: string, roof: string, depth: number) {
  const c = paintOf(w, wall, depth);
  box(w, X, D, 0, bw, bd, bh, c);
  const rh = bd * 0.45;
  poly(w, [[X + bw, D, bh], [X + bw, D + bd, bh], [X + bw, D + bd / 2, bh + rh]], w.t(mix(wall, "#2A3038", 0.18), depth));
  poly(w, [[X - 0.6, D - 0.6, bh - 0.3], [X + bw + 0.6, D - 0.6, bh - 0.3], [X + bw + 0.6, D + bd / 2, bh + rh], [X - 0.6, D + bd / 2, bh + rh]], w.t(roof, depth));
  poly(w, [[X - 0.6, D + bd / 2, bh + rh], [X + bw + 0.6, D + bd / 2, bh + rh], [X + bw + 0.6, D + bd + 0.6, bh - 0.3], [X - 0.6, D + bd + 0.6, bh - 0.3]], w.t(mix(roof, "#FFFFFF", 0.18), depth));
}
/** 앞면(D 면)의 창: 층마다 줄, 밤에는 몇 칸이 켜진다 */
function nearWindows(w: World, X: number, D: number, Z: number, bw: number, bh: number, floor: number, cols: number, glass: string, lit: number, depth: number) {
  const { p, r } = w;
  const cw = bw / cols;
  for (let z = Z + floor * 0.55; z + floor * 0.55 < Z + bh; z += floor) {
    if (p.night) {
      for (let i = 0; i < cols; i++)
        if (r() < lit) {
          const x = X + i * cw + cw * 0.2;
          poly(w, [[x, D - 0.05, z], [x + cw * 0.6, D - 0.05, z], [x + cw * 0.6, D - 0.05, z + floor * 0.45], [x, D - 0.05, z + floor * 0.45]], r() < 0.8 ? "#FFD68A" : "#FFF1CF");
        }
    } else poly(w, [[X + cw * 0.2, D - 0.05, z], [X + bw - cw * 0.2, D - 0.05, z], [X + bw - cw * 0.2, D - 0.05, z + floor * 0.4], [X + cw * 0.2, D - 0.05, z + floor * 0.4]], w.t(glass, depth), 0.75);
  }
}
/** 옆면(X+ 면)의 창 */
function sideWindows(w: World, X: number, D: number, Z: number, bd: number, bh: number, floor: number, cols: number, glass: string, lit: number, depth: number) {
  const { p, r } = w;
  const cd = bd / cols;
  for (let z = Z + floor * 0.55; z + floor * 0.55 < Z + bh; z += floor) {
    if (p.night) {
      for (let i = 0; i < cols; i++)
        if (r() < lit * 0.8) {
          const d = D + i * cd + cd * 0.2;
          poly(w, [[X + 0.05, d, z], [X + 0.05, d + cd * 0.6, z], [X + 0.05, d + cd * 0.6, z + floor * 0.45], [X + 0.05, d, z + floor * 0.45]], "#F2C474");
        }
    } else poly(w, [[X + 0.05, D + cd * 0.2, z], [X + 0.05, D + bd - cd * 0.2, z], [X + 0.05, D + bd - cd * 0.2, z + floor * 0.4], [X + 0.05, D + cd * 0.2, z + floor * 0.4]], w.t(mix(glass, "#1E2630", 0.3), depth), 0.7);
  }
}
/** 땅 띠: D0~D1 사이를 보이는 X 범위 내내 */
function band(w: World, D0: number, D1: number, fill: string, Z = 0, opacity?: number) {
  const [a, b] = w.span((D0 + D1) / 2, Math.abs(D1 - D0) + 4);
  poly(w, [[a, D0, Z], [b, D0, Z], [b, D1, Z], [a, D1, Z]], fill, opacity);
}
/** 언덕 비탈: 앞 D(땅 높이 0)에서 능선 D 의 높이 hAt(X) 까지 올라가는 면 */
function hill(w: World, front: number, back: number, hAt: (X: number) => number, fill: string, step = 6) {
  const [a, b] = w.span((front + back) / 2, back - front + 60);
  const top: V3[] = [];
  for (let X = a; X <= b; X += step) top.push([X, back, hAt(X)]);
  poly(w, [...top, [b, front, 0], [a, front, 0]], fill);
}

/** 먼 끝을 하늘빛에 묻는다: D0~D1 를 얇은 띠로 나눠 점점 짙게 */
function fadeTo(w: World, D0: number, D1: number, color: string, steps = 8) {
  for (let i = 0; i < steps; i++) {
    const a = D0 + ((D1 - D0) * i) / steps;
    band(w, a, D1 + 400, color, 0, 0.16 + 0.1 * i);
  }
}
/** 하늘(화면에 똑바로): 세 색, 해(새벽·노을), 구름(낮), 별·달(밤). 땅이 덮지 않은 위쪽에 보인다 */
function skyBack(w: World) {
  const { p, R, id, r } = w;
  w.els.push(
    <defs key={w.els.length}>
      <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={p.sky[0]} />
        <stop offset="0.55" stopColor={p.sky[1]} />
        <stop offset="1" stopColor={p.sky[2]} />
      </linearGradient>
      <radialGradient id={`${id}-glow`}>
        <stop offset="0" stopColor={p.sun?.glow ?? "#fff"} stopOpacity="0.9" />
        <stop offset="1" stopColor={p.sun?.glow ?? "#fff"} stopOpacity="0" />
      </radialGradient>
    </defs>,
  );
  w.els.push(<rect key={w.els.length} x={-R * 2} y={-R * 2} width={R * 4} height={R * 4} fill={`url(#${id}-sky)`} />);
  if (p.sun) {
    const sx = p.sun.x > 200 ? R * 0.45 : -R * 0.5;
    w.els.push(<circle key={w.els.length} cx={sx} cy={-R * 0.55} r={R * 0.4} fill={`url(#${id}-glow)`} />);
    w.els.push(<circle key={w.els.length} cx={sx} cy={-R * 0.55} r={R * 0.09} fill={p.sun.c} />);
  }
  if (p.night) {
    for (let i = 0; i < 40; i++) w.els.push(<circle key={w.els.length} cx={(r() - 0.5) * R * 2.4} cy={-R * 1.2 + r() * R * 1.1} r={r() < 0.15 ? 0.45 : 0.25} fill="#FFFFFF" opacity={0.4 + r() * 0.5} />);
    w.els.push(<circle key={w.els.length} cx={R * 0.45} cy={-R * 0.62} r={R * 0.08} fill="#F6EBC8" />);
    w.els.push(<circle key={w.els.length} cx={R * 0.45 + R * 0.035} cy={-R * 0.62 - R * 0.03} r={R * 0.07} fill={p.sky[0]} />);
  } else {
    const cf = p.tintA ? mix("#FFFFFF", p.tint, 0.28) : "#FFFFFF";
    for (let i = 0; i < 3; i++) {
      const cx = -R * 0.8 + i * R * 0.75 + r() * R * 0.2;
      const cy = -R * (0.95 - r() * 0.3);
      const s = R * (0.05 + r() * 0.04);
      w.els.push(
        <g key={w.els.length} fill={cf} opacity={0.85}>
          <ellipse cx={cx} cy={cy} rx={s * 3} ry={s * 0.8} />
          <ellipse cx={cx - s} cy={cy - s * 0.6} rx={s * 1.4} ry={s} />
          <ellipse cx={cx + s * 0.8} cy={cy - s * 0.8} rx={s * 1.6} ry={s * 1.2} />
        </g>,
      );
    }
  }
}
const CARS = ["#F4F4F2", "#3B4250", "#C9473F", "#5A7BB5", "#D9D4C7"];
/** 작은 차(X 를 따라 달린다): 몸통과 지붕 */
function car(w: World, X: number, D: number, Z: number, len: number, color: string, toward = 1, across = false) {
  const { p } = w;
  const bw = across ? len * 0.42 : len;
  const bd = across ? len : len * 0.42;
  if (!p.night) disc(w, X + bw / 2, D + bd / 2, Z, len * 0.5, "#111418", 0.25);
  box(w, X, D, Z + len * 0.12, bw, bd, len * 0.22, paintOf(w, color, 0));
  box(w, X + bw * (across ? 0.1 : 0.25), D + bd * (across ? 0.25 : 0.1), Z + len * 0.34, bw * (across ? 0.8 : 0.5), bd * (across ? 0.5 : 0.8), len * 0.16, paintOf(w, p.night ? "#2A3352" : mix(color, "#8FB0C8", 0.55), 0));
  if (p.night) {
    const [x, y] = w.P(across ? X + bw / 2 : toward > 0 ? X + bw : X, across ? (toward > 0 ? D + bd : D) : D + bd / 2, Z + len * 0.22);
    w.els.push(<circle key={w.els.length} cx={f2(x)} cy={f2(y)} r={f2(len * w.k * 0.12)} fill="#FFF3C4" />);
  }
}

// ── 강 뷰(높은 층): 내려다본 강변 도로와 공원, 넓은 강과 다리·유람선, 강 건너 아파트 단지, 먼 산의 탑 ─────────────

function river(w: World) {
  const { t, p, r } = w;
  skyBack(w);
  // 먼 산 두 겹과 탑
  hill(w, 240, 262, (X) => 46 + Math.sin(X / 40) * 12 + Math.sin(X / 13) * 4, t("#7E96A6", 0.95), 8);
  const peakX = -175;
  const hillH = (X: number) => 30 + Math.sin(X / 34) * 7 + 34 * Math.max(0, 1 - Math.abs(X - peakX) / 60) ** 1.5;
  hill(w, 210, 232, hillH, t("#7C9A8E", 0.85), 6);
  const top = hillH(peakX);
  box(w, peakX - 0.6, 231, top, 1.2, 1.2, 24, paintOf(w, "#E8E4DC", 0.6));
  box(w, peakX - 2, 230.4, top + 16, 4, 2.4, 3, paintOf(w, "#E8E4DC", 0.6));
  if (p.night) disc(w, peakX, 231.6, top + 18, 3, "#FFC46B");
  band(w, 104, 212, t("#9AAB92", 0.6));
  // 강 건너 아파트 단지: 멀리서부터
  for (const D of [214, 196, 178, 160, 142, 124, 108]) {
    if (!w.seen(D, 40)) continue;
    const hz = w.hz(D);
    const [a, b] = w.span(D, 30);
    let X = Math.floor(a / 30) * 30 + ((D / 6) % 13);
    while (X < b) {
      const bw = 18 + r() * 6;
      const bh = 34 + r() * 30;
      const base = r() < 0.6 ? "#ECE8E0" : r() < 0.5 ? "#DCD8D0" : "#E6DCCB";
      const c = paintOf(w, base, hz);
      box(w, X, D, 0, bw, 6, bh, c);
      nearWindows(w, X, D, 0, bw, bh, 3, 6, "#8E9FB2", 0.42, hz);
      sideWindows(w, X + bw, D, 0, 6, bh, 3, 2, "#8E9FB2", 0.42, hz);
      box(w, X + bw * 0.4, D + 1.5, bh, bw * 0.2, 3, 2.4, paintOf(w, base, hz));
      X += bw + 8 + r() * 6;
    }
  }
  // 건너편 둔치: 길, 풀밭, 나무
  band(w, 98, 104, t("#93B77E", 0.5));
  band(w, 95, 98, t("#9CA0A6", 0.5));
  for (let i = 0, [a, b] = w.span(96, 10); i < 16; i++) car(w, a + r() * (b - a), 95.6 + (i % 2) * 1.2, 0, 2.6, CARS[i % 5], 1);
  for (let X = w.span(101)[0]; X < w.span(101)[1]; X += 7 + r() * 5) tree(w, X, 100.5, 2.2, "#5E9A55", 0.45);
  // 강: 물빛(먼 쪽은 하늘을 비춘다), 잔물결
  const water = mix(t("#4B8DB3", 0.1), p.sky[2], p.night ? 0.12 : 0.28);
  band(w, 14, 95, water);
  band(w, 60, 95, mix(water, p.sky[1], 0.18), 0, 0.6);
  for (let i = 0; i < 120; i++) {
    const D = 16 + r() * 78;
    const [a, b] = w.span(D);
    const X = a + r() * (b - a);
    line(w, [[X, D, 0], [X + 2 + r() * 4, D, 0]], "#FFFFFF", 0.35, 0.22 + r() * 0.2);
  }
  // 유람선과 물살
  const bx = w.span(40)[0] + (w.span(40)[1] - w.span(40)[0]) * 0.55;
  line(w, [[bx - 2, 41.5, 0], [bx - 16, 38, 0]], "#FFFFFF", 0.4, 0.5);
  line(w, [[bx - 2, 43, 0], [bx - 16, 46.5, 0]], "#FFFFFF", 0.4, 0.5);
  box(w, bx, 40.5, 0, 10, 3.6, 1.2, paintOf(w, "#F4F2EE", 0));
  box(w, bx + 2, 41, 1.2, 6, 2.6, 1.4, paintOf(w, p.night ? "#FFD68A" : "#DCE6EE", 0));
  // 다리: 교각, 상판(바깥쪽으로 강을 건넌다), 차, 밤 불빛
  const Xb = w.span(55)[0] + (w.span(55)[1] - w.span(55)[0]) * 0.28;
  for (let D = 92; D >= 18; D -= 9) {
    box(w, Xb + 1, D, 0, 3, 1.4, 5, paintOf(w, "#C9C3B8", w.hz(D) * 0.5));
    poly(w, [[Xb + 1, D, 0], [Xb + 4, D, 0], [Xb + 4.6, D - 4, 0], [Xb + 1.6, D - 4, 0]], "#0E2238", 0.18);
  }
  box(w, Xb, 13, 5, 5, 84, 1.1, paintOf(w, "#ECE8E1", 0.1));
  for (let i = 0; i < 12; i++) car(w, Xb + 0.6 + (i % 2) * 2.2, 16 + r() * 76, 6.1, 2, CARS[i % 5], 1, true);
  if (p.night) for (let D = 15; D < 96; D += 5) disc(w, Xb + 5, D, 6.4, 0.5, "#FFE3A3");
  // 이쪽: 축대, 공원(자전거 길·나무), 강변 도로(차)
  band(w, 12, 14, t("#D8D2C4"));
  band(w, 4, 12, t("#86B86A"));
  band(w, 7.6, 9, t("#E6D6BC"));
  for (let X = w.span(11)[0]; X < w.span(11)[1]; X += 6 + r() * 4) tree(w, X, 10.6, 2, "#5E9A55");
  band(w, -8, 4, t("#7F858E"));
  for (let X = Math.floor(w.span(-2)[0] / 8) * 8; X < w.span(-2)[1]; X += 8) line(w, [[X, -2, 0], [X + 4, -2, 0]], "#FFFFFF", 0.3, 0.7);
  for (let i = 0, [a, b] = w.span(-2); i < 14; i++) car(w, a + r() * (b - a), i % 2 ? -5.4 : 0.4, 0, 2.6, CARS[i % 5], i % 2 ? -1 : 1);
  if (p.night) for (let X = w.span(5)[0]; X < w.span(5)[1]; X += 10) disc(w, X, 5, 0, 1.6, "#FFE0A0", 0.7);
  band(w, -400, -8, t("#BDB6AA"));
}

// ── 고층 빌딩 뷰(높은 층): 내려다본 블록과 길, 유리 외벽 빌딩 숲, 먼 초고층 탑 ─────────────

function city(w: World) {
  const { t, p, r } = w;
  skyBack(w);
  band(w, -400, 520, t("#6D727B", 0.4));
  fadeTo(w, 440, 520, p.sky[2]);
  const tower = (X: number, D: number, bw: number, bd: number, bh: number, glassBase: string, stone: boolean) => {
    const hz = w.hz(D);
    const base = stone ? glassBase : mix(glassBase, p.sky[1], p.night ? 0 : 0.2);
    const c = paintOf(w, base, hz);
    box(w, X, D, 0, bw, bd, bh, c);
    if (stone) {
      nearWindows(w, X, D, 0, bw, bh, 4, Math.max(2, Math.round(bw / 4)), "#5F7387", 0.5, hz);
      sideWindows(w, X + bw, D, 0, bd, bh, 4, Math.max(2, Math.round(bd / 4)), "#5F7387", 0.5, hz);
    } else if (p.night) {
      nearWindows(w, X, D, 0, bw, bh, 4, Math.max(3, Math.round(bw / 3)), "#000", 0.42, hz);
      sideWindows(w, X + bw, D, 0, bd, bh, 4, Math.max(3, Math.round(bd / 3)), "#000", 0.42, hz);
    } else {
      // 유리 외벽: 세로 멀리언, 층 줄 몇 개, 하늘이 비친 띠
      for (let x = X + 3; x < X + bw - 1; x += 4) line(w, [[x, D - 0.05, 0], [x, D - 0.05, bh]], "#FFFFFF", 0.25, 0.3);
      for (let d = D + 3; d < D + bd - 1; d += 4) line(w, [[X + bw + 0.05, d, 0], [X + bw + 0.05, d, bh]], "#FFFFFF", 0.2, 0.18);
      poly(w, [[X, D - 0.05, bh * 0.55], [X + bw * 0.45, D - 0.05, bh], [X + bw * 0.7, D - 0.05, bh], [X, D - 0.05, bh * 0.25]], "#FFFFFF", 0.14);
    }
    // 옥상: 기계실·헬기장
    if (bw > 16 && bd > 16) {
      box(w, X + bw * 0.3, D + bd * 0.3, bh, bw * 0.3, bd * 0.3, 3, paintOf(w, mix(base, "#9AA2AA", 0.5), hz));
      if (r() < 0.5) disc(w, X + bw * 0.25, D + bd * 0.75, bh, Math.min(bw, bd) * 0.16, w.t("#E0B84A", hz), 0.8);
    }
    if (p.night) disc(w, X + bw / 2, D + bd / 2, bh + 3.4, 0.9, "#FF4D4D");
  };
  // 먼 초고층 탑: 가늘어지는 세 마디와 첨탑
  const sX = w.span(430)[0] + (w.span(430)[1] - w.span(430)[0]) * 0.62;
  const glassTall = mix("#A7B6C6", p.sky[1], p.night ? 0 : 0.2);
  box(w, sX, 430, 0, 26, 26, 260, paintOf(w, glassTall, 0.75));
  box(w, sX + 4, 434, 260, 18, 18, 140, paintOf(w, glassTall, 0.75));
  box(w, sX + 7.5, 437.5, 400, 11, 11, 90, paintOf(w, glassTall, 0.75));
  line(w, [[sX + 13, 443, 490], [sX + 13, 443, 540]], t("#C9D2DC", 0.7), 0.5);
  if (p.night) for (let z = 20; z < 480; z += 14) if (r() < 0.6) disc(w, sX + 13, 430, z, 3, "#FFE2A6", 0.55);
  // 블록마다 탑 몇 채(길은 블록 사이 땅), 멀리서부터
  const blocks: [number, number][] = [];
  for (let D = 380; D >= 20; D -= 72) {
    const [a, b] = w.span(D + 30, 60);
    for (let X = Math.floor(a / 72) * 72; X < b; X += 72) blocks.push([X, D]);
  }
  for (const [bx, bD] of blocks) {
    if (!w.seen(bD, 80)) continue;
    poly(w, [[bx + 6, bD + 6, 0], [bx + 66, bD + 6, 0], [bx + 66, bD + 66, 0], [bx + 6, bD + 66, 0]], t("#8A9086", w.hz(bD)));
    const n = 1 + Math.floor(r() * 3);
    const lots: [number, number, number, number][] = n === 1 ? [[bx + 14, bD + 14, 40, 40]] : n === 2 ? [[bx + 10, bD + 36, 24, 24], [bx + 38, bD + 10, 22, 26]] : [[bx + 10, bD + 40, 20, 20], [bx + 36, bD + 36, 22, 22], [bx + 12, bD + 10, 24, 20]];
    lots.sort((m, q) => q[1] - m[1] || m[0] - q[0]);
    for (const [X, D, bw, bd] of lots) {
      const stone = r() < 0.3;
      tower(X, D, bw, bd, 40 + r() * (D < 120 ? 120 : 220), stone ? (r() < 0.5 ? "#D9CFC0" : "#C9BFB0") : r() < 0.5 ? "#7FA3BD" : "#93AFC3", stone);
    }
    // 블록 둘레 가로수
    for (let X = bx + 8; X < bx + 64; X += 9) crown(w, X, bD + 4, 0, 1.6, t("#5E9658", w.hz(bD)));
  }
  if (p.night) for (let i = 0; i < 60; i++) {
    const D = 20 + r() * 360;
    const [a, b] = w.span(D);
    disc(w, a + r() * (b - a), Math.round(D / 72) * 72 + 2.5, 0, 0.9, i % 2 ? "#FF7563" : "#FFF1C2", 0.9);
  }
}

// ── 해변 뷰(높은 층): 내려다본 호텔 지붕과 해안 도로, 소나무 줄, 파라솔 핀 모래사장, 바닷가 파도, 먼바다와 섬 ─────────────

function beach(w: World) {
  const { t, p, r } = w;
  skyBack(w);
  // 바다: 먼 쪽부터 깊은 빛, 얕은 빛
  band(w, 52, 420, mix(t("#2F6EA6", 0.3), p.sky[2], p.night ? 0.1 : 0.22));
  band(w, 52, 150, t("#3D93BE"), 0, 0.85);
  band(w, 52, 82, t("#5FBFCB"), 0, 0.85);
  band(w, 52, 62, t("#8ED8D6"), 0, 0.8);
  fadeTo(w, 118, 178, p.sky[2]);
  // 섬과 배
  const isl = w.span(150)[0] + (w.span(150)[1] - w.span(150)[0]) * 0.24;
  hill(w, 138, 150, (X) => Math.max(0, 14 - Math.abs(X - isl) * 0.3 + Math.sin(X / 6) * 1.5), t("#6F8E86", 0.7), 3);
  const shipX = w.span(104)[0] + (w.span(104)[1] - w.span(104)[0]) * 0.62;
  box(w, shipX, 104, 0, 12, 3.4, 1.8, paintOf(w, "#F1EFEA", 0.4));
  box(w, shipX + 3, 104.5, 1.8, 5, 2.4, 1.8, paintOf(w, "#E0DCD3", 0.4));
  // 잔물결과 바닷가 앞 파도 세 줄(물가와 나란히)
  for (let i = 0; i < 160; i++) {
    const D = 62 + Math.pow(r(), 1.2) * 220;
    const [a, b] = w.span(D);
    const X = a + r() * (b - a);
    line(w, [[X, D, 0], [X + 2 + r() * 5, D, 0]], "#FFFFFF", 0.35, 0.18 + r() * 0.22);
  }
  for (const [D, op, wd] of [
    [62, 0.5, 0.5],
    [57, 0.65, 0.7],
    [54, 0.8, 0.9],
  ] as const) {
    const [a, b] = w.span(D);
    const list: V3[] = [];
    for (let X = a; X <= b; X += 3) list.push([X, D + Math.sin(X / 5) * 0.6, 0]);
    line(w, list, "#FFFFFF", wd, op, D === 62 ? "10 6" : undefined);
  }
  // 젖은 모래, 마른 모래, 하얀 거품
  band(w, 13, 52, t("#F1DDB2"));
  band(w, 46, 52, t("#D9C095"));
  {
    const [a, b] = w.span(52);
    const list: V3[] = [];
    for (let X = a; X <= b; X += 2) list.push([X, 52 + Math.sin(X / 3) * 0.5, 0]);
    line(w, list, "#FFFFFF", 1.1, 0.9);
  }
  // 파라솔·돗자리·사람
  const pc = ["#E8584D", "#F2C14E", "#4D9BD6", "#58B38A", "#F28AB2", "#FFFFFF"];
  for (let i = 0; i < 70; i++) {
    const D = 16 + r() * 28;
    const [a, b] = w.span(D);
    const X = a + r() * (b - a);
    if (r() < 0.35) {
      poly(w, [[X, D, 0], [X + 2.4, D, 0], [X + 2.4, D + 1.4, 0], [X, D + 1.4, 0]], t(pc[(i + 2) % pc.length]));
      continue;
    }
    if (!p.night) disc(w, X + 1.4, D - 0.8, 0, 2.4, "#3A2E1C", 0.16);
    line(w, [[X, D, 0], [X, D, 3]], t("#6B5A4A"), 0.25);
    disc(w, X, D, 3, 2.2, t(pc[i % pc.length]));
  }
  for (let i = 0; i < 50; i++) {
    const D = 14 + r() * 38;
    const [a, b] = w.span(D);
    disc(w, a + r() * (b - a), D, 0.6, 0.4, t(["#3B2C25", "#E8584D", "#4D9BD6"][i % 3]));
  }
  // 산책로, 소나무 줄, 해안 도로, 호텔 지붕
  band(w, 10, 13, t("#D8CBB6"));
  for (let X = w.span(8.5)[0]; X < w.span(8.5)[1]; X += 3.6 + r() * 2) tree(w, X, 8.5, 1.8, "#4F8A5A");
  band(w, 0, 7, t("#7C828B"));
  for (let X = Math.floor(w.span(3.5)[0] / 8) * 8; X < w.span(3.5)[1]; X += 8) line(w, [[X, 3.5, 0], [X + 4, 3.5, 0]], "#FFFFFF", 0.3, 0.7);
  for (let i = 0, [a, b] = w.span(3.5); i < 16; i++) car(w, a + r() * (b - a), i % 2 ? 0.8 : 4.4, 0, 2.6, CARS[i % 5], i % 2 ? 1 : -1);
  if (p.night) for (let X = w.span(9.5)[0]; X < w.span(9.5)[1]; X += 9) disc(w, X, 9.6, 0, 1.5, "#FFE0A0", 0.8);
  band(w, -400, 0, t("#C8C2B8"));
  for (let X = Math.floor(w.span(-12)[0] / 22) * 22; X < w.span(-12)[1]; X += 22) box(w, X, -16, 0, 6, 5, 2, paintOf(w, "#A9A49B", 0));
}

// ── 논 뷰(낮은 층): 울타리 너머 농로와 전봇대, 바둑판 논과 물 댄 논, 마을 지붕과 비닐하우스, 먼 산 ─────────────

function paddy(w: World) {
  const { t, p, r } = w;
  skyBack(w);
  hill(w, 145, 162, (X) => 22 + Math.sin(X / 30) * 6 + Math.sin(X / 11) * 2, t("#8FA7B6", 0.7), 6);
  hill(w, 126, 142, (X) => 13 + Math.sin(X / 22 + 1) * 4 + Math.sin(X / 9) * 1.5, t("#6E9A7A", 0.5), 5);
  band(w, 96, 128, t("#7FA86A", 0.4));
  // 나무 줄과 마을: 집(파란·주황·기와 지붕), 비닐하우스
  for (let X = w.span(122)[0]; X < w.span(122)[1]; X += 4 + r() * 4) tree(w, X, 120 + r() * 6, 2.6 + r(), "#4F7F55", 0.55);
  const roofs = ["#4F7DB8", "#D9774A", "#4C5560", "#5A9E8F"];
  for (const D of [112, 100]) {
    const [a, b] = w.span(D, 20);
    for (let X = a; X < b; X += 16 + r() * 12) {
      if (r() < 0.35) {
        // 비닐하우스: 반원 지붕이 바깥 쪽으로 길게
        const len = 14;
        poly(w, [[X, D, 0], [X + 4, D, 0], [X + 4, D + len, 0], [X, D + len, 0]], t("#C9D3CF", w.hz(D)));
        for (let i = 0; i <= 8; i++) {
          const a1 = (Math.PI * i) / 8;
          if (i) line(w, [[X + 2 - Math.cos(a1 - Math.PI / 8) * 2, D, Math.sin(a1 - Math.PI / 8) * 2.4], [X + 2 - Math.cos(a1) * 2, D, Math.sin(a1) * 2.4]], t("#EEF2F0", w.hz(D)), 0.5);
        }
        poly(w, [[X + 4, D, 0], [X + 4, D + len, 0], [X + 2, D + len, 2.4], [X + 2, D, 2.4]], t("#E2E8E6", w.hz(D)), 0.95);
        poly(w, [[X, D, 0], [X + 4, D, 0], [X + 3.4, D, 1.4], [X + 2, D, 2.4], [X + 0.6, D, 1.4]], t("#F4F7F6", w.hz(D)));
      } else house(w, X, D, 7 + r() * 3, 5, 3, "#F1ECE2", roofs[Math.floor(r() * roofs.length)], w.hz(D));
      if (p.night && r() < 0.6) disc(w, X + 2, D - 0.1, 1.4, 0.5, "#FFD68A");
    }
  }
  // 논: 바둑판(둑으로 나뉨), 모 줄, 물 댄 논 하나
  const greens = ["#9CC66A", "#8DBE5C", "#A8CF73", "#86B857"];
  const fieldD = [86, 72, 58, 44, 30, 16];
  let fi = 0;
  for (const D of fieldD) {
    const [a, b] = w.span(D + 7, 30);
    for (let X = Math.floor(a / 26) * 26; X < b; X += 26) {
      const flooded = fi++ % 9 === 4;
      const fill = flooded ? mix(p.sky[2], t("#9CC66A"), 0.3) : t(greens[(fi + Math.floor(D / 14)) % greens.length], w.hz(D) * 0.6);
      poly(w, [[X + 0.6, D + 0.5, 0], [X + 25.4, D + 0.5, 0], [X + 25.4, D + 13.5, 0], [X + 0.6, D + 13.5, 0]], fill);
      if (!flooded && D < 60) for (let x = X + 1.6; x < X + 25; x += 1.6) line(w, [[x, D + 1, 0], [x, D + 13, 0]], t("#6E9F47"), 0.18, 0.55);
      if (flooded) line(w, [[X + 4, D + 7, 0], [X + 20, D + 7, 0]], "#FFFFFF", 0.4, 0.35);
    }
  }
  // 둑(밝은 흙): 논 사이로 X·D 방향
  for (const D of [...fieldD, 100]) band(w, D - 0.5, D + 0.5, t("#D9C9A0", w.hz(D) * 0.5));
  // 농로와 트럭
  band(w, 6, 15.5, t("#86B857"));
  band(w, 2, 6, t("#D8C7A2"));
  const tx = w.span(4)[0] + (w.span(4)[1] - w.span(4)[0]) * 0.62;
  car(w, tx, 3, 0, 3.4, "#4F7DB8", 1);
  // 전봇대와 전깃줄(농로를 따라)
  const poles: number[] = [];
  for (let X = Math.floor(w.span(7)[0] / 34) * 34; X < w.span(7)[1] + 34; X += 34) poles.push(X);
  for (const X of poles) {
    box(w, X, 7, 0, 0.5, 0.5, 13, paintOf(w, "#8A7F72", 0));
    box(w, X - 1.6, 7, 11.6, 3.7, 0.4, 0.35, paintOf(w, "#7A6F64", 0));
  }
  for (let i = 1; i < poles.length; i++)
    for (const off of [-1.3, 0, 1.6]) {
      const a = poles[i - 1] + 0.25 + off;
      const b = poles[i] + 0.25 + off;
      line(w, [[a, 7.2, 12], [(a + b) / 2, 7.2, 10.8], [b, 7.2, 12]], t("#3F3D3B"), 0.15, 0.8);
    }
  // 앞: 마당 풀과 나무 울타리
  band(w, -400, 2, t("#7DB35A"));
  for (let X = Math.floor(w.span(1)[0] / 3) * 3; X < w.span(1)[1]; X += 3) box(w, X, 0.6, 0, 0.4, 0.4, 2.4, paintOf(w, "#A07850", 0));
  {
    const [a, b] = w.span(1);
    box(w, a, 0.6, 1.6, b - a, 0.25, 0.3, paintOf(w, "#B88B5E", 0));
  }
  if (p.night) for (let i = 0; i < 30; i++) {
    const D = 8 + r() * 80;
    const [a, b] = w.span(D);
    disc(w, a + r() * (b - a), D, 2 + r() * 3, 0.25, "#F4F79A", 0.9);
  }
}

// ── 산 뷰(낮은 층): 마당 돌담과 소나무, 겹겹이 물러나는 숲 능선, 화강암 봉우리, 골짜기 안개, 정자 ─────────────

function mountain(w: World) {
  const { t, p, r } = w;
  skyBack(w);
  const light = !p.sun || p.sun.x < 200;
  // [앞 D, 능선 D, 높이, 오르내림, 색, 숲]
  const layers: [number, number, number, number, string, boolean][] = [
    [138, 170, 58, 14, "#8FA9B9", false],
    [104, 136, 44, 12, "#6F9886", true],
    [72, 102, 32, 9, "#5E8C6E", true],
    [40, 70, 22, 7, "#55836A", true],
  ];
  const peakX = w.span(170)[0] + (w.span(170)[1] - w.span(170)[0]) * 0.55;
  band(w, -400, 170, t("#7FAE5E"));
  layers.forEach(([front, back, base, amp, c, forest], li) => {
    const ph = r() * 9;
    const hAt = (X: number) => base + Math.sin(X / 26 + ph) * amp * 0.6 + Math.sin(X / 9 + ph) * amp * 0.2 + (li === 0 ? 30 * Math.max(0, 1 - Math.abs(X - peakX) / 44) ** 1.4 : 0);
    const hz = w.hz(back);
    hill(w, front, back, hAt, t(c, hz), 4);
    // 빛 받는 비탈은 밝게, 반대 비탈은 어둡게(능선 마디마다)
    {
      const [a, b] = w.span((front + back) / 2, back - front + 60);
      for (let X = a; X < b; X += 8) {
        const up = hAt(X + 8) > hAt(X);
        poly(w, [[X, front, 0], [X + 8, front, 0], [X + 8, back, hAt(X + 8)], [X, back, hAt(X)]], up === light ? "#FFFFFF" : "#0E1A14", up === light ? 0.07 : 0.1);
      }
    }
    if (li === 0) {
      const top = hAt(peakX);
      poly(w, [[peakX - 9, back - 6, top - 12], [peakX - 3, back, top - 1], [peakX + 4, back, top - 1.5], [peakX + 10, back - 6, top - 14], [peakX + 2, back - 8, top - 18]], t("#DADCDA", hz), 0.85);
    }
    if (forest) {
      const greens = li === 3 ? ["#3F6E52", "#4B7B56", "#5C8C5E", "#35624A"] : li === 2 ? ["#46765A", "#548461", "#62906A"] : ["#4E7E62", "#5C8A6A", "#678F6E"];
      const [a, b] = w.span((front + back) / 2, back - front + 40);
      const step = li === 3 ? 3.2 : 4;
      for (let f = 1; f >= 0.06; f -= li === 3 ? 0.09 : 0.12)
        for (let X = a; X < b; X += step) {
          const D = front + f * (back - front);
          const Z = hAt(X) * f;
          const s2 = (li === 3 ? 1.6 : 1.2) * (0.8 + r() * 0.5);
          const xx = X + (r() - 0.5) * 2;
          const col = t(greens[Math.floor(r() * greens.length)], hz * 0.7);
          if (r() < 0.55) poly(w, [[xx - s2, D, Z], [xx, D, Z + s2 * 2.2], [xx + s2, D, Z]], col);
          else crown(w, xx, D, Z, s2 * 0.8, col);
        }
    }
    // 골짜기 안개(이 언덕 앞)
    if (li < 3 && !p.night) {
      const [a, b] = w.span(front - 4, 30);
      poly(w, [[a, front - 4, 2], [b, front - 4, 2], [b, front - 4, 9], [a, front - 4, 9]], "#FFFFFF", p.sun && p.sun.x > 200 ? 0.45 : 0.25);
    }
  });
  // 가까운 능선 위 정자
  {
    const D = 70;
    const X = w.span(D)[0] + (w.span(D)[1] - w.span(D)[0]) * 0.62;
    const z = 22 + 6;
    box(w, X, D - 2, z, 0.4, 0.4, 3, paintOf(w, "#5B3A2E", 0.3));
    box(w, X + 4, D - 2, z, 0.4, 0.4, 3, paintOf(w, "#5B3A2E", 0.3));
    poly(w, [[X - 1.4, D - 3.4, z + 3], [X + 5.8, D - 3.4, z + 3], [X + 4.4, D - 1.4, z + 4.6], [X, D - 1.4, z + 4.6]], t("#4C3A33", 0.3));
  }
  // 마당: 디딤돌, 돌담 두 줄, 소나무
  for (let i = 0; i < 7; i++) {
    const D = 4 + i * 4.5;
    disc(w, w.span(D)[0] + (w.span(D)[1] - w.span(D)[0]) * 0.5 + Math.sin(i) * 2, D, 0, 1.1, t("#C9C2B5"));
  }
  for (const [Z, off] of [
    [0, 0],
    [1.1, 1.3],
  ] as const) {
    const [a, b] = w.span(36);
    for (let X = Math.floor(a / 2.6) * 2.6 + off; X < b; X += 2.6) box(w, X, 35, Z, 2.4, 1.6, 1.1, paintOf(w, r() < 0.5 ? "#B9B2A6" : "#A79F93", 0));
  }
  const pX = w.span(20)[0] + (w.span(20)[1] - w.span(20)[0]) * 0.3;
  if (!p.night) disc(w, pX + 6, 16, 0, 6, "#1C2A18", 0.2);
  poly(w, [[pX - 0.4, 20, 0], [pX + 0.4, 20, 0], [pX + 1.6, 20, 8], [pX + 0.4, 20, 14], [pX - 0.4, 20, 14], [pX + 0.6, 20, 8]], t("#7A5544"));
  for (const [dx, z, rad] of [
    [0.4, 14, 5],
    [3.4, 10.4, 4],
    [-2.6, 11.6, 3.6],
    [1.4, 7.4, 3.4],
  ] as const) {
    disc(w, pX + dx, 20, z, rad, t("#2F5E43"));
    disc(w, pX + dx - 0.6, 20, z + 0.5, rad * 0.65, t("#4A7F57"));
  }
}

// ── 도로 뷰(낮은 층): 이쪽 보도와 가로수·가로등, 차선·횡단보도·차와 버스, 건너편 보도·정류장·전봇대, 상가 줄 ─────────────

function road(w: World) {
  const { t, p, r } = w;
  skyBack(w);
  // 상가 줄: 앞면(방 쪽)에 1층 가게(유리·차양·간판), 위층 창, 세로 간판
  const signs = ["#E6544A", "#2F7BC9", "#F2B33D", "#3FA36B", "#7A5BC4", "#EE7A3A"];
  const walls = ["#B8735C", "#E4D6BE", "#EDEBE6", "#9AA6B4", "#D9B48C", "#C9C1B4"];
  const [a, b] = w.span(19, 24);
  let X = Math.floor(a / 12) * 12;
  let i = 0;
  while (X < b) {
    const bw = 9 + r() * 6;
    const bh = 9 + r() * 12;
    const base = walls[i % walls.length];
    const c = paintOf(w, base, 0);
    box(w, X, 19, 0, bw, 12, bh, c);
    nearWindows(w, X, 19, 4.6, bw, bh - 4.6, 2.4, Math.max(2, Math.round(bw / 2.4)), "#8FA9BB", 0.55, 0);
    sideWindows(w, X + bw, 19, 4.6, 12, bh - 4.6, 2.4, 4, "#8FA9BB", 0.5, 0);
    // 1층 가게 유리와 문
    poly(w, [[X + 0.4, 18.96, 0.2], [X + bw - 0.4, 18.96, 0.2], [X + bw - 0.4, 18.96, 3], [X + 0.4, 18.96, 3]], p.night ? "#FFE1A8" : t("#9FBCCB"));
    poly(w, [[X + bw * 0.62, 18.94, 0.2], [X + bw * 0.62 + 1.4, 18.94, 0.2], [X + bw * 0.62 + 1.4, 18.94, 2.6], [X + bw * 0.62, 18.94, 2.6]], p.night ? "#F4C77E" : t("#7FA2B5"));
    // 차양(앞으로 나온 줄무늬)과 그늘
    if (!p.night) poly(w, [[X + 0.4, 18.9, 2.2], [X + bw - 0.4, 18.9, 2.2], [X + bw - 0.4, 18.9, 3], [X + 0.4, 18.9, 3]], "#1B1F26", 0.22);
    const aw = t(signs[(i + 3) % signs.length]);
    poly(w, [[X + 0.2, 17.6, 3.1], [X + bw - 0.2, 17.6, 3.1], [X + bw - 0.2, 19, 3.6], [X + 0.2, 19, 3.6]], aw);
    for (let s = X + 0.2; s < X + bw - 0.6; s += 1.2) poly(w, [[s, 17.6, 3.1], [s + 0.6, 17.6, 3.1], [s + 0.6, 19, 3.6], [s, 19, 3.6]], "#FFFFFF", 0.5);
    // 가로 간판(흰 글자 자리)
    const sc = signs[i % signs.length];
    poly(w, [[X + 0.3, 18.9, 3.7], [X + bw - 0.3, 18.9, 3.7], [X + bw - 0.3, 18.9, 4.5], [X + 0.3, 18.9, 4.5]], p.night ? mix(sc, "#FFFFFF", 0.25) : t(sc));
    for (let k = 0; k < 3; k++) {
      const x0 = X + 1 + k * ((bw - 2) / 3);
      poly(w, [[x0, 18.85, 3.95], [x0 + (bw - 4) / 3, 18.85, 3.95], [x0 + (bw - 4) / 3, 18.85, 4.25], [x0, 18.85, 4.25]], "#FFFFFF", 0.9);
    }
    // 세로 간판
    if (i % 2 === 0) {
      const vx = X + bw - 1.2;
      poly(w, [[vx, 18.6, 5.4], [vx + 0.8, 18.6, 5.4], [vx + 0.8, 18.6, 9.6], [vx, 18.6, 9.6]], p.night ? mix(signs[(i + 2) % 6], "#FFFFFF", 0.3) : t(signs[(i + 2) % 6]));
    }
    X += bw + 0.6;
    i++;
  }
  // 건너편 보도: 정류장, 가로수, 전봇대와 전깃줄
  band(w, 14.4, 19, t("#CBC2B3"));
  band(w, 14, 14.4, t("#E2DCD1"));
  const stopX = w.span(16)[0] + (w.span(16)[1] - w.span(16)[0]) * 0.55;
  box(w, stopX, 17, 0, 0.2, 0.2, 2.6, paintOf(w, "#4A5563", 0));
  box(w, stopX + 6, 17, 0, 0.2, 0.2, 2.6, paintOf(w, "#4A5563", 0));
  poly(w, [[stopX, 17.2, 0.3], [stopX + 6, 17.2, 0.3], [stopX + 6, 17.2, 2.5], [stopX, 17.2, 2.5]], "#DDEFF7", 0.35);
  box(w, stopX - 0.3, 16.2, 2.6, 6.8, 1.8, 0.2, paintOf(w, "#4A5563", 0));
  const poles: number[] = [];
  for (let x = Math.floor(w.span(15.5)[0] / 26) * 26 + 7; x < w.span(15.5)[1] + 26; x += 26) {
    tree(w, x - 9, 15.6, 2.4, "#6FA35C");
    box(w, x, 15.4, 0, 0.35, 0.35, 11, paintOf(w, "#8C857D", 0));
    box(w, x - 1.2, 15.4, 10, 2.8, 0.3, 0.25, paintOf(w, "#8C857D", 0));
    poles.push(x);
  }
  for (let k = 1; k < poles.length; k++)
    for (const off of [-1, 0.2, 1.4]) {
      const a1 = poles[k - 1] + off;
      const b1 = poles[k] + off;
      line(w, [[a1, 15.6, 10.2], [(a1 + b1) / 2, 15.6, 8.8], [b1, 15.6, 10.2]], t("#3F3D3B"), 0.12, 0.85);
    }
  // 도로: 아스팔트, 중앙선 두 줄, 차선, 횡단보도
  band(w, 0.4, 14, t("#6C7079"));
  band(w, 6.9, 7.1, t("#F2C23D"));
  band(w, 7.4, 7.6, t("#F2C23D"));
  for (const D of [3.6, 10.8]) for (let x = Math.floor(w.span(D)[0] / 6) * 6; x < w.span(D)[1]; x += 6) line(w, [[x, D, 0], [x + 3, D, 0]], "#FFFFFF", 0.2, 0.8);
  const cw = w.span(7)[0] + (w.span(7)[1] - w.span(7)[0]) * 0.3;
  for (let x = cw; x < cw + 9; x += 1.5) poly(w, [[x, 0.6, 0], [x + 0.75, 0.6, 0], [x + 0.75, 13.8, 0], [x, 13.8, 0]], "#FFFFFF", 0.85);
  // 차와 버스(먼 차선부터)
  const busX = w.span(11)[0] + (w.span(11)[1] - w.span(11)[0]) * 0.55;
  if (!p.night) disc(w, busX + 6, 12.2, 0, 6, "#111418", 0.25);
  box(w, busX, 10.9, 0.3, 12, 2.6, 3, paintOf(w, "#3FA35C", 0));
  for (let k = 0; k < 6; k++) poly(w, [[busX + 0.8 + k * 1.8, 10.86, 1.6], [busX + 2.2 + k * 1.8, 10.86, 1.6], [busX + 2.2 + k * 1.8, 10.86, 2.8], [busX + 0.8 + k * 1.8, 10.86, 2.8]], p.night ? "#FFE6B0" : t("#BFD6E6"));
  for (let k = 0; k < 4; k++) {
    const D = [11.4, 8.4, 4.6, 1.6][k];
    const [a1, b1] = w.span(D);
    for (let x = a1 + r() * 10; x < b1; x += 14 + r() * 14) if (k !== 0 || x < busX - 6 || x > busX + 14) car(w, x, D, 0, 4.2, CARS[Math.floor(r() * CARS.length)], k < 2 ? -1 : 1);
  }
  // 이쪽 보도: 연석, 보도블록, 가로등, 가까운 가로수
  band(w, 0, 0.4, t("#E2DCD1"));
  band(w, -400, 0, t("#D6CDBF"));
  for (let x = Math.floor(w.span(-2)[0] / 2) * 2; x < w.span(-2)[1]; x += 2) line(w, [[x, -8, 0], [x, 0, 0]], t("#BFB6A8"), 0.12, 0.8);
  const lampX = w.span(-1)[0] + (w.span(-1)[1] - w.span(-1)[0]) * 0.7;
  box(w, lampX, -1, 0, 0.35, 0.35, 12, paintOf(w, "#5D6670", 0));
  box(w, lampX - 0.2, -1, 12, 0.6, 3, 0.25, paintOf(w, "#5D6670", 0));
  disc(w, lampX + 0.1, 1.6, 11.8, 0.6, p.night ? "#FFE7A8" : t("#E9E4DA"));
  if (p.night) poly(w, [[lampX - 2, 0.6, 0], [lampX + 2.6, 0.6, 0], [lampX + 2.6, 4.6, 0], [lampX - 2, 4.6, 0]], "#FFE7A8", 0.18);
  tree(w, w.span(-1.5)[0] + (w.span(-1.5)[1] - w.span(-1.5)[0]) * 0.2, -1.5, 3.4, "#76AD60");
}

/** 풍경마다 축척 k(바깥 1 = 화면 k), 유리 가운데에 오는 바깥 자리(X0, D0), 세로 옮김, 대기에 묻히기 시작·끝나는 D, 씨앗 */
const SCENES: Record<ViewKind, { draw: (w: World) => void; k: number; X0: number; D0: number; oy: number; near: number; far: number; seed: number }> = {
  river: { draw: river, k: 0.22, X0: 0, D0: 85, oy: 0, near: 60, far: 260, seed: 11 },
  city: { draw: city, k: 0.13, X0: 0, D0: 170, oy: 14, near: 80, far: 460, seed: 23 },
  beach: { draw: beach, k: 0.18, X0: 0, D0: 80, oy: 0, near: 40, far: 220, seed: 37 },
  paddy: { draw: paddy, k: 0.2, X0: 0, D0: 80, oy: 2, near: 20, far: 300, seed: 51 },
  mountain: { draw: mountain, k: 0.26, X0: 0, D0: 100, oy: 16, near: 30, far: 380, seed: 67 },
  road: { draw: road, k: 1, X0: 0, D0: 12, oy: 8, near: 0, far: 60, seed: 83 },
};

/** 풍경 하나를 (0, 0) 둘레 반지름 R 안에 그린 것 */
function scene(kind: ViewKind, phase: Phase, id: string, R: number): ReactNode[] {
  const s = SCENES[kind];
  const w = world(id, phase, s.seed, R, s.k, s.X0, s.D0, s.oy, s.near, s.far);
  s.draw(w);
  return w.els;
}

/** 창의 두께(벽 단위): 유리는 벽 안쪽으로 이만큼 들어가 있다 */
const DEPTH = 0.14;
/** 유리 가운데에서 풍경을 채우는 반지름(화면 단위): 유리(가로 약 41)와 넘길 때 옮기는 만큼(data-mx·my)을 덮는다 */
const PANE_R = 40;

/** 창살 자리(유리 너비·높이의 비율): 세로살 v, 가로살 h */
export interface Bars {
  v: number[];
  h: number[];
}
const CROSS: Bars = { v: [0.5], h: [0.5] };

interface PaneOpts {
  /** 창살(없으면 가운데 십자) */
  bars?: Bars;
  /** 풍경을 채우는 반지름(화면 단위): 큰 창은 넓게 */
  R?: number;
  /** 풍경을 이만큼 내려 위쪽에 하늘을 더 보인다(화면 단위) */
  dy?: number;
}

/** 건너편 건물이 통창 위까지 차는 풍경은 이만큼 내려 하늘을 조금 보인다 */
const TALL_DY: Partial<Record<ViewKind, number>> = { river: 12, city: 14 };

/**
 * 바닥까지 내려오는 통창(벽 cells 칸)의 풍경: 유리 너비의 절반과 넘길 때 옮기는 만큼을 덮는 반지름(세 칸 64, 다섯 칸 84),
 * 강·빌딩 풍경은 내림.
 */
export const tallPane = (kind: ViewKind, cells: number) => ({ R: 64 + Math.max(0, cells - 3) * 10, dy: TALL_DY[kind] });

/**
 * 창 하나(벽 좌표의 유리 자리 x, y, w, h): 창의 두께(안쪽 옆면·창턱), 유리 너머의 풍경, 유리 안쪽 그늘과 반사, 창살.
 * 벽 그림은 벽의 기울기(src/room/iso.tsx 의 벽 틀)를 따라 비스듬히 그려지지만, 풍경은 그 기울기를 되돌려 화면에 똑바로 선다:
 * 바깥 세상이 방과 같은 아이소메트릭으로 그려져 있어 벽 틀이 덧기울이지 않게 하는 것이다. 왼쪽 벽 창은 같은 세상을 좌우로 뒤집어 본다. 벽 안쪽으로 들어간 방향은 오른쪽 벽이면 (+d, −d), 왼쪽 벽이면 (−d, −d)(벽 좌표)라
 * 오른쪽 벽은 왼쪽 옆면이, 왼쪽 벽은 오른쪽 옆면이, 둘 다 아래 창턱이 보인다. 풍경은 `win-parallax` 묶음에 들어 방을 끌면
 * 덜 따라온다(src/room/zoom.tsx). data-mx·my 는 풍경을 옮길 수 있는 만큼(화면 단위). weather 는 유리 위에 덧그릴 날씨(벽 좌표).
 */
export function windowPane(
  kind: ViewKind,
  phase: Phase,
  id: string,
  side: "left" | "right",
  x: number,
  y: number,
  w: number,
  h: number,
  weather?: (x: number, y: number, w: number, h: number) => ReactNode,
  opts: PaneOpts = {},
): ReactNode {
  const p = PAL[phase];
  const d = DEPTH;
  const bars = opts.bars ?? CROSS;
  const right = side === "right";
  // 유리(창 안쪽 면): 오른쪽 벽은 오른쪽·위로, 왼쪽 벽은 왼쪽·위로 물러난 자리와 창 구멍이 겹치는 곳
  const gx = right ? x + d : x;
  const gw = w - d;
  const gh = h - d;
  const clip = `${id}-pane`;
  // 벽 틀: u → (TW/2, ±TH/2), w → (0, UH). 그 기울기를 되돌리면 안쪽은 화면 픽셀 단위로 똑바르다
  const a = TW / 2;
  const b = right ? TH / 2 : -TH / 2;
  const dd = UH;
  const cu = gx + gw / 2;
  const cw = y + gh / 2;
  const unskew = `matrix(${1 / a},${-b / (a * dd)},0,${1 / dd},${cu},${cw})`;
  const frame = "#F4F2EE";
  const jamb = mix(frame, "#8C8478", 0.32);
  const sill = mix(frame, "#B8AFA2", 0.18);
  // 안쪽 옆면(벽 두께)과 창턱
  const jambPts = right
    ? `${x},${y} ${x + d},${y} ${x + d},${y + h - d} ${x},${y + h}`
    : `${x + w},${y} ${x + w - d},${y} ${x + w - d},${y + h - d} ${x + w},${y + h}`;
  const sillPts = right ? `${x},${y + h} ${x + d},${y + h - d} ${x + w},${y + h - d} ${x + w},${y + h}` : `${x},${y + h} ${x},${y + h - d} ${x + w - d},${y + h - d} ${x + w},${y + h}`;
  return (
    <g>
      <defs>
        <clipPath id={clip}>
          <rect x={gx} y={y} width={gw} height={gh} />
        </clipPath>
        <linearGradient id={`${id}-shade-top`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1E1A16" stopOpacity="0.32" />
          <stop offset="1" stopColor="#1E1A16" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-shade-side`} x1={right ? "0" : "1"} y1="0" x2={right ? "1" : "0"} y2="0">
          <stop offset="0" stopColor="#1E1A16" stopOpacity="0.22" />
          <stop offset="1" stopColor="#1E1A16" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <g transform={unskew}>
          <g className="win-parallax" data-mx={8} data-my={8}>
            <g transform={`${opts.dy ? `translate(0 ${opts.dy})` : ""}${right ? "" : " scale(-1 1)"}`.trim() || undefined}>{scene(kind, phase, `${id}-${kind}`, opts.R ?? PANE_R)}</g>
          </g>
        </g>
        {weather?.(gx, y, gw, gh)}
        {/* 유리 안쪽 그늘: 위 창틀 아래, 옆면 곁 */}
        <rect x={gx} y={y} width={gw} height={0.16} fill={`url(#${id}-shade-top)`} />
        <rect x={right ? gx : gx + gw - 0.14} y={y} width={0.14} height={gh} fill={`url(#${id}-shade-side)`} />
        {/* 유리에 비친 빛 두 줄 */}
        <path d={`M ${gx + gw * 0.18} ${y + gh} L ${gx + gw * 0.42} ${y} L ${gx + gw * 0.52} ${y} L ${gx + gw * 0.28} ${y + gh} Z`} fill="#FFFFFF" opacity={p.night ? 0.05 : 0.13} />
        <path d={`M ${gx + gw * 0.6} ${y + gh} L ${gx + gw * 0.78} ${y} L ${gx + gw * 0.82} ${y} L ${gx + gw * 0.64} ${y + gh} Z`} fill="#FFFFFF" opacity={p.night ? 0.04 : 0.1} />
      </g>
      {/* 창살(유리와 같은 깊이) */}
      {bars.v.map((f) => (
        <rect key={`v${f}`} x={gx + gw * f - 0.02} y={y} width={0.04} height={gh} fill={frame} />
      ))}
      {bars.h.map((f) => (
        <rect key={`h${f}`} x={gx} y={y + gh * f - 0.02} width={gw} height={0.04} fill={frame} />
      ))}
      <polygon points={jambPts} fill={jamb} />
      <polygon points={sillPts} fill={sill} />
    </g>
  );
}

/** 동그란 창이 풍경을 담는 배율: 네모 창(유리 높이 약 1.06)에 맞춘 구도를 지름 0.64 안에 담는다 */
const ROUND_SCALE = 0.62;

/**
 * 동그란 창 유리 안의 풍경(벽 좌표 원 cx, cy, r): 네모 창과 같은 세상을 작게 담고, 가장자리로 갈수록 벽 두께의 그늘이 진다.
 * 움직임 폭(data-mx·my)은 창이 작은 만큼 절반이다.
 */
export function roundPane(
  kind: ViewKind,
  phase: Phase,
  id: string,
  side: "left" | "right",
  cx: number,
  cy: number,
  r: number,
  weather?: (x: number, y: number, w: number, h: number) => ReactNode,
): ReactNode {
  const right = side === "right";
  const a = TW / 2;
  const b = right ? TH / 2 : -TH / 2;
  const unskew = `matrix(${1 / a},${-b / (a * UH)},0,${1 / UH},${cx},${cy})`;
  const clip = `${id}-pane`;
  const k = ROUND_SCALE;
  return (
    <g>
      <defs>
        <clipPath id={clip}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
        <radialGradient id={`${id}-rim`} cx={right ? "0.58" : "0.42"} cy="0.6" r="0.62">
          <stop offset="0.62" stopColor="#1E1A16" stopOpacity="0" />
          <stop offset="1" stopColor="#1E1A16" stopOpacity="0.34" />
        </radialGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <g transform={unskew}>
          <g className="win-parallax" data-mx={4} data-my={4}>
            <g transform={`scale(${right ? k : -k} ${k})`}>{scene(kind, phase, `${id}-${kind}`, PANE_R)}</g>
          </g>
        </g>
        {weather?.(cx - r, cy - r, r * 2, r * 2)}
        <circle cx={cx} cy={cy} r={r} fill={`url(#${id}-rim)`} />
        <path d={`M ${cx - r * 0.5} ${cy + r * 0.7} L ${cx - r * 0.05} ${cy - r * 0.85} L ${cx + r * 0.2} ${cy - r * 0.8} L ${cx - r * 0.25} ${cy + r * 0.75} Z`} fill="#FFFFFF" opacity={PAL[phase].night ? 0.05 : 0.12} />
      </g>
    </g>
  );
}

/** 풍경만 따로(점검 화면·설정의 고르기 칸): 유리보다 넓게, 오른쪽 벽 창에서 보는 방향으로 */
export function ViewArt({ kind, phase, id }: { kind: ViewKind; phase: Phase; id: string }) {
  return (
    <svg viewBox="-60 -45 120 90" width="100%" style={{ display: "block" }}>
      {scene(kind, phase, `${id}-${kind}`, 64)}
    </svg>
  );
}
