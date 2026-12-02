// 창밖 풍경: 창유리(벽 좌표의 사각형) 안에 그 블라썸이 고른 바깥 풍경을 시각에 맞춰 그린다.
// 풍경은 가로 400 × 세로 300 의 판에 그린 뒤 유리 크기로 줄인다(유리는 4:3). 높은 층(강·빌딩·해변)은 내려다보아
// 지평선이 위에 있고 먼 것이 작고, 낮은 층(논·산·도로)은 눈높이라 지평선이 가운데쯤이고 가까운 것이 크다.
// 시각은 색으로 말한다: 먼 것일수록 그 시각의 대기색(haze)에 묻히고, 새벽은 보랏빛, 노을은 주홍빛, 밤은 어둡게 덮는다.
// 밤에 켜진 창·가로등·차 불빛은 덮지 않는다. 같은 풍경은 늘 같은 모양이다(정해진 씨앗의 난수).

import type { ReactNode } from "react";
import type { Phase } from "../lib/time";
import { TH, TW, UH } from "./iso";

export type ViewKind = "river" | "city" | "paddy" | "mountain" | "beach" | "road";

export const VIEWS: { kind: ViewKind; name: string; high: boolean }[] = [
  { kind: "river", name: "강 뷰", high: true },
  { kind: "city", name: "고층 빌딩 뷰", high: true },
  { kind: "beach", name: "해변 뷰", high: true },
  { kind: "paddy", name: "논 뷰", high: false },
  { kind: "mountain", name: "산 뷰", high: false },
  { kind: "road", name: "도로 뷰", high: false },
];

const W = 400;
const H = 300;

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

// ── 난수·모양 도우미 ──────────────────────────────────────────────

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

/** 능선: y0 둘레로 amp 만큼 오르내리는 부드러운 선 아래를 bottom 까지 채운 모양 */
function ridge(r: () => number, y0: number, amp: number, step: number, bottom = H, peaks: [number, number][] = []) {
  const pts: [number, number][] = [];
  const ph = r() * 10;
  for (let x = -20; x <= W + 20; x += step) {
    let y = y0 + Math.sin(x / 70 + ph) * amp * 0.45 + Math.sin(x / 23 + ph * 2) * amp * 0.18 + (r() - 0.5) * amp * 0.5;
    for (const [px, ph2] of peaks) y -= ph2 * Math.max(0, 1 - Math.abs(x - px) / 70) ** 1.6;
    pts.push([x, y]);
  }
  let d = `M ${pts[0][0]} ${bottom} L ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0b] = pts[i - 1];
    const [x1, y1] = pts[i];
    d += ` Q ${x0} ${y0b} ${(x0 + x1) / 2} ${(y0b + y1) / 2}`;
  }
  const last = pts[pts.length - 1];
  return { d: `${d} L ${last[0]} ${last[1]} L ${last[0]} ${bottom} Z`, pts };
}

/** 능선의 x 자리 높이 */
function ridgeAt(pts: [number, number][], x: number) {
  for (let i = 1; i < pts.length; i++)
    if (pts[i][0] >= x) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  return pts[pts.length - 1][1];
}

function cloud(key: string, cx: number, cy: number, s: number, fill: string, o = 0.9) {
  return (
    <g key={key} fill={fill} opacity={o}>
      <ellipse cx={cx} cy={cy} rx={30 * s} ry={7 * s} />
      <ellipse cx={cx - 11 * s} cy={cy - 5 * s} rx={13 * s} ry={9 * s} />
      <ellipse cx={cx + 7 * s} cy={cy - 8 * s} rx={15 * s} ry={12 * s} />
      <ellipse cx={cx + 20 * s} cy={cy - 3 * s} rx={10 * s} ry={7 * s} />
    </g>
  );
}

/** 하늘: 위·가운데·아래 세 색, 해(새벽·노을)와 구름(낮), 별·달(밤) */
function sky(id: string, p: Pal, horizon: number, r: () => number, clouds = true): ReactNode[] {
  const els: ReactNode[] = [
    <defs key="sky-defs">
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
    <rect key="sky" x={0} y={0} width={W} height={horizon + 2} fill={`url(#${id}-sky)`} />,
  ];
  if (p.sun) {
    const y = horizon - 16;
    els.push(<circle key="sun-glow" cx={p.sun.x} cy={y} r={p.sun.r * 5} fill={`url(#${id}-glow)`} />);
    els.push(<circle key="sun" cx={p.sun.x} cy={y} r={p.sun.r} fill={p.sun.c} />);
  }
  if (p.night) {
    for (let i = 0; i < 46; i++) {
      const x = r() * W;
      const y = r() * horizon * 0.85;
      els.push(<circle key={`st${i}`} cx={x} cy={y} r={r() < 0.15 ? 1.1 : 0.6} fill="#FFFFFF" opacity={0.4 + r() * 0.5} />);
    }
    els.push(<circle key="moon" cx={318} cy={Math.max(26, horizon * 0.3)} r={11} fill="#F6EBC8" />);
    els.push(<circle key="moon-cut" cx={324} cy={Math.max(26, horizon * 0.3) - 4} r={9.5} fill={p.sky[0]} opacity={0.96} />);
  } else if (clouds) {
    const cf = p.tintA ? mix("#FFFFFF", p.tint, 0.28) : "#FFFFFF";
    const n = 4;
    for (let i = 0; i < n; i++) els.push(cloud(`cl${i}`, 30 + (i * W) / n + r() * 50, horizon * (0.18 + r() * 0.45), 0.55 + r() * 0.6, cf, 0.85));
  }
  return els;
}

/** 창 격자: 낮엔 유리(하늘을 조금 비춘다), 밤엔 몇몇이 켜진다 */
function windowsGrid(
  key: string,
  r: () => number,
  p: Pal,
  x: number,
  y: number,
  w: number,
  h: number,
  cw: number,
  ch: number,
  gap: number,
  dayGlass: string,
  litShare = 0.5,
): ReactNode[] {
  const out: ReactNode[] = [];
  const cols = Math.max(1, Math.floor((w - gap) / (cw + gap)));
  const rows = Math.max(1, Math.floor((h - gap) / (ch + gap)));
  const ox = x + (w - (cols * (cw + gap) - gap)) / 2;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const wx = ox + i * (cw + gap);
      const wy = y + gap + j * (ch + gap);
      let fill = dayGlass;
      if (p.night) fill = r() < litShare ? (r() < 0.8 ? "#FFD68A" : "#FFF3D6") : "#1A2140";
      else if (r() < 0.12) fill = mix(dayGlass, "#FFFFFF", 0.35);
      out.push(<rect key={`${key}-${i}-${j}`} x={wx} y={wy} width={cw} height={ch} fill={fill} />);
      if (!p.night && ch >= 2.4) out.push(<rect key={`${key}-${i}-${j}-sh`} x={wx} y={wy} width={cw} height={ch * 0.3} fill="#1B2430" opacity={0.22} />);
    }
  return out;
}

// ── 원근: 눈높이(eye)의 가운데 소실점(VP)으로 모이는 옆면과, 눈보다 낮은 지붕 ─────────────

const VP = 200;

/**
 * 네모난 건물(정면 x..x+w, top..bottom)의 옆면과 지붕. 소실점의 왼쪽에 선 건물은 오른쪽 옆면이, 오른쪽에 선 건물은 왼쪽 옆면이
 * 보이고, 지붕은 눈보다 낮을 때만 보인다. deep 은 건물의 깊이(소실점까지 가는 몫, 0~1), 옆면은 빛을 덜 받아 어둡다.
 */
function block(key: string, x: number, top: number, w: number, bottom: number, eye: number, deep: number, sideFill: string, roofFill: string): ReactNode[] {
  const out: ReactNode[] = [];
  const cx = x + w / 2;
  const toward = (px: number, py: number): [number, number] => [px + (VP - px) * deep, py + (eye - py) * deep];
  if (top > eye + 1) {
    const [ax, ay] = toward(x, top);
    const [bx, by] = toward(x + w, top);
    out.push(<path key={`${key}-roof`} d={`M ${x} ${top} L ${x + w} ${top} L ${bx} ${by} L ${ax} ${ay} Z`} fill={roofFill} />);
  }
  if (Math.abs(cx - VP) > w * 0.25) {
    const sx = cx < VP ? x + w : x;
    const [tx, ty] = toward(sx, top);
    const [bx, by] = toward(sx, bottom);
    out.push(<path key={`${key}-side`} d={`M ${sx} ${top} L ${tx} ${ty} L ${bx} ${by} L ${sx} ${bottom} Z`} fill={sideFill} />);
  }
  return out;
}

// ── 강 뷰(높은 층): 건너편 아파트 숲과 산, 넓은 강과 다리, 이쪽 강변 공원과 도로 ─────────────

function river(id: string, p: Pal): ReactNode[] {
  const r = rng(11);
  const t = toner(p);
  const horizon = 128;
  const els = sky(id, p, horizon, r);
  // 먼 산과 탑
  const far = ridge(r, 104, 16, 16, 132, [[96, 22]]);
  els.push(<path key="far" d={far.d} fill={t("#7E9AA8", 0.85)} />);
  const tx = 96;
  const ty = ridgeAt(far.pts, tx);
  els.push(
    <g key="tower" fill={t("#E8E4DC", 0.6)}>
      <rect x={tx - 1} y={ty - 30} width={2} height={30} />
      <rect x={tx - 3.4} y={ty - 22} width={6.8} height={4.5} rx={1.5} />
      <rect x={tx - 0.5} y={ty - 40} width={1} height={10} />
    </g>,
  );
  if (p.night) els.push(<circle key="tower-l" cx={tx} cy={ty - 20} r={2.2} fill="#FFC46B" />);
  // 건너편 아파트 숲: 먼 줄과 가까운 줄
  for (const [row, base, hMin, hMax, depth] of [
    [0, 126, 12, 30, 0.75],
    [1, 132, 8, 22, 0.55],
  ] as const) {
    let x = -6 + r() * 6;
    while (x < W) {
      const bw = 7 + r() * 11;
      const bh = hMin + r() * (hMax - hMin);
      const body = t(r() < 0.6 ? "#E6E2DA" : r() < 0.5 ? "#D7D4CF" : "#C9C3B8", depth);
      els.push(<rect key={`ap${row}-${x.toFixed(1)}`} x={x} y={base - bh} width={bw} height={bh} fill={body} />);
      els.push(<rect key={`aps${row}-${x.toFixed(1)}`} x={x + bw * 0.72} y={base - bh} width={bw * 0.28} height={bh} fill={t("#9C9CA4", depth)} opacity={0.35} />);
      if (p.night)
        for (let f = base - bh + 2; f < base - 1; f += 2.4)
          for (let c = x + 1; c < x + bw - 1; c += 2.2) if (r() < 0.42) els.push(<rect key={`apl${row}-${x.toFixed(1)}-${f.toFixed(1)}-${c.toFixed(1)}`} x={c} y={f} width={1.2} height={1} fill="#FFD68A" />);
      if (!p.night)
        for (let f = base - bh + 2; f < base - 1; f += 2.4) els.push(<rect key={`apf${row}-${x.toFixed(1)}-${f.toFixed(1)}`} x={x + 0.8} y={f} width={bw - 1.6} height={0.5} fill={t("#B5B3AE", depth)} opacity={0.7} />);
      x += bw + 1 + r() * 4;
    }
  }
  // 건너편 강변: 둔치 풀밭과 강변 도로
  els.push(<rect key="farbank" x={0} y={132} width={W} height={5} fill={t("#93B77E", 0.45)} />);
  els.push(<rect key="farroad" x={0} y={136} width={W} height={2.2} fill={t("#A7A9AE", 0.45)} />);
  // 강
  const w0 = mix(t("#79AFCB", 0.2), p.sky[2], p.night ? 0.25 : 0.4);
  const w1 = t("#3E7EA6");
  els.push(
    <defs key="w-defs">
      <linearGradient id={`${id}-water`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={w0} />
        <stop offset="1" stopColor={w1} />
      </linearGradient>
    </defs>,
  );
  els.push(<rect key="water" x={0} y={138} width={W} height={126} fill={`url(#${id}-water)`} />);
  // 해·달이 비친 빛기둥
  const glintX = p.sun ? p.sun.x : p.night ? 318 : null;
  if (glintX !== null)
    for (let i = 0; i < 16; i++) {
      const y = 142 + i * 7.4;
      const w = 6 + r() * 14 + i * 0.6;
      els.push(<rect key={`gl${i}`} x={glintX - w / 2 + (r() - 0.5) * 6} y={y} width={w} height={1.3} fill={p.night ? "#F6EBC8" : p.sun!.c} opacity={0.55} />);
    }
  // 잔물결
  for (let i = 0; i < 90; i++) {
    const y = 142 + Math.pow(r(), 0.8) * 120;
    const len = 3 + (y - 138) * 0.09 + r() * 6;
    els.push(<rect key={`rp${i}`} x={r() * W} y={y} width={len} height={0.8} fill="#FFFFFF" opacity={0.18 + r() * 0.2} />);
  }
  // 다리: 아치가 이어진 상판, 교각, 차, 밤 불빛
  const deckY = 176;
  const deck = t("#ECE8E1", 0.15);
  for (let x = -10; x < W + 40; x += 38) {
    els.push(<rect key={`pier${x}`} x={x - 2} y={deckY + 4} width={4} height={13} fill={t("#BDB8AF", 0.15)} />);
    els.push(<rect key={`pierr${x}`} x={x - 2} y={deckY + 17} width={4} height={9} fill={t("#BDB8AF", 0.15)} opacity={0.25} />);
    els.push(<path key={`arc${x}`} d={`M ${x + 2} ${deckY + 4} Q ${x + 19} ${deckY - 9} ${x + 36} ${deckY + 4}`} fill="none" stroke={t("#D4CEC4", 0.15)} strokeWidth={1.6} />);
  }
  els.push(<rect key="deck" x={0} y={deckY} width={W} height={4.5} fill={deck} />);
  els.push(<rect key="deck-sh" x={0} y={deckY + 4.5} width={W} height={1.4} fill={t("#8E8A84", 0.15)} />);
  els.push(<rect key="deck-water-sh" x={0} y={deckY + 6} width={W} height={7} fill="#0E2238" opacity={0.18} />);
  for (let i = 0; i < 22; i++) {
    const cx = r() * W;
    const lane = r() < 0.5 ? deckY + 0.6 : deckY + 2.4;
    els.push(<rect key={`bc${i}`} x={cx} y={lane} width={3.2} height={1.5} rx={0.6} fill={p.night ? (lane < deckY + 2 ? "#FFF1C2" : "#FF6B5A") : ["#F4F4F4", "#3B4250", "#C9473F", "#5A7BB5"][i % 4]} />);
  }
  if (p.night)
    for (let x = 4; x < W; x += 13) {
      els.push(<circle key={`bl${x}`} cx={x} cy={deckY - 0.6} r={0.9} fill="#FFE3A3" />);
      els.push(<rect key={`blr${x}`} x={x - 0.6} y={deckY + 8} width={1.2} height={16 + (x % 5)} fill="#FFD68A" opacity={0.35} />);
    }
  // 유람선과 물살
  els.push(
    <g key="boat">
      <path d="M 232 224 L 268 224 L 263 230 L 236 230 Z" fill={t("#F4F2EE")} />
      <rect x={240} y={219} width={18} height={5} rx={1} fill={t("#E2DED6")} />
      <rect x={242} y={220.5} width={14} height={1.6} fill={p.night ? "#FFD68A" : t("#6C8FB1")} />
      <path d="M 236 230 L 200 238 M 263 230 L 296 239" stroke="#FFFFFF" strokeWidth={0.9} opacity={0.55} />
    </g>,
  );
  // 이쪽 강변: 나무 줄, 풀밭, 자전거 길, 강변 도로
  els.push(<rect key="nearbank" x={0} y={262} width={W} height={38} fill={t("#86B86A")} />);
  els.push(<path key="bike" d="M 0 276 Q 120 270 220 277 T 400 274 L 400 280 Q 300 283 220 282 T 0 282 Z" fill={t("#E6D6BC")} />);
  els.push(<rect key="hw" x={0} y={288} width={W} height={12} fill={t("#7F858E")} />);
  for (let x = 0; x < W; x += 16) els.push(<rect key={`hwl${x}`} x={x} y={293.6} width={8} height={0.8} fill="#FFFFFF" opacity={0.7} />);
  for (let i = 0; i < 9; i++) {
    const cx = r() * W;
    const top = r() < 0.5;
    els.push(<rect key={`hc${i}`} x={cx} y={top ? 289.6 : 295.2} width={6} height={3} rx={1} fill={p.night ? (top ? "#FFF1C2" : "#FF6B5A") : ["#F4F4F4", "#3B4250", "#C9473F", "#5A7BB5"][i % 4]} />);
  }
  for (let x = 6; x < W; x += 15 + r() * 8) {
    const s = 5 + r() * 3;
    if (!p.night) els.push(<ellipse key={`trs${x.toFixed(1)}`} cx={x + s * 0.7} cy={266 + s * 0.5} rx={s * 1.1} ry={s * 0.4} fill="#1E3A1A" opacity={0.22} />);
    els.push(<circle key={`tr${x.toFixed(1)}`} cx={x} cy={264} r={s} fill={t("#5E9A55")} />);
    els.push(<circle key={`trh${x.toFixed(1)}`} cx={x - s * 0.3} cy={264 - s * 0.3} r={s * 0.55} fill={t("#7DB66B")} />);
  }
  if (p.night) for (let x = 10; x < W; x += 34) els.push(<circle key={`pl${x}`} cx={x} cy={279} r={2.4} fill="#FFE0A0" opacity={0.85} />);
  return els;
}

// ── 고층 빌딩 뷰(높은 층): 먼 스카이라인과 초고층 탑, 유리 외벽의 가운데 줄, 양옆에 가까운 건물 ─────────────

function tower(key: string, r: () => number, p: Pal, t: (c: string, d?: number) => string, x: number, top: number, w: number, depth: number, glassBase: string, crown: "flat" | "slant" | "step" | "spire"): ReactNode[] {
  const out: ReactNode[] = [];
  const glass = t(mix(glassBase, p.sky[1], p.night ? 0 : 0.25), depth);
  const side = t(mix(glassBase, "#2D3A4A", 0.3), depth);
  // 뒤의 건물이 앞 건물의 옆면에 가리게: 옆면·지붕을 먼저, 정면을 위에
  out.push(...block(key, x, top, w, H, CITY_EYE, depth > 0.2 ? 0.05 : 0.09, side, t(mix(glassBase, "#FFFFFF", 0.35), depth)));
  out.push(<rect key={`${key}-b`} x={x} y={top} width={w} height={H - top} fill={glass} />);
  if (crown === "slant") out.push(<path key={`${key}-c`} d={`M ${x} ${top} L ${x + w} ${top - w * 0.35} L ${x + w} ${top} Z`} fill={glass} />);
  if (crown === "step") out.push(<rect key={`${key}-c`} x={x + w * 0.2} y={top - 12} width={w * 0.6} height={12} fill={glass} />);
  if (crown === "spire") {
    out.push(<rect key={`${key}-c`} x={x + w * 0.3} y={top - 16} width={w * 0.4} height={16} fill={glass} />);
    out.push(<rect key={`${key}-sp`} x={x + w / 2 - 0.6} y={top - 34} width={1.2} height={18} fill={t("#C8CED6", depth)} />);
  }
  if (p.night) {
    const tipY = crown === "spire" ? top - 34 : crown === "step" ? top - 12 : crown === "slant" ? top - w * 0.35 : top;
    out.push(<circle key={`${key}-red`} cx={crown === "slant" ? x + w - 1 : x + w / 2} cy={tipY + 1} r={1.4} fill="#FF4D4D" />);
    out.push(...windowsGrid(`${key}-w`, r, p, x + 1, top + 2, w - 2, H - top - 2, Math.max(1.4, w / 9), 1.6, 1.2, glass, 0.48));
  } else {
    // 유리 외벽: 세로 멀리언과 층 줄, 하늘이 비친 빛 띠
    for (let mx = x + 3; mx < x + w - 1; mx += Math.max(3, w / 8)) out.push(<rect key={`${key}-m${mx.toFixed(1)}`} x={mx} y={top} width={0.6} height={H - top} fill="#FFFFFF" opacity={0.22} />);
    for (let fy = top + 4; fy < H; fy += 4.2) out.push(<rect key={`${key}-f${fy.toFixed(1)}`} x={x} y={fy} width={w} height={0.5} fill="#203040" opacity={0.12} />);
    out.push(<path key={`${key}-sheen`} d={`M ${x} ${top + 20} L ${x + w * 0.5} ${top} L ${x + w * 0.75} ${top} L ${x} ${top + 48} Z`} fill="#FFFFFF" opacity={0.16} />);
  }
  return out;
}

/** 고층 빌딩 뷰의 눈높이: 이보다 낮은 건물은 지붕이 보인다 */
const CITY_EYE = 150;

function city(id: string, p: Pal): ReactNode[] {
  const r = rng(23);
  const t = toner(p);
  const els = sky(id, p, H, r);
  // 먼 스카이라인
  let x = -4;
  while (x < W) {
    const bw = 10 + r() * 16;
    const top = 120 + r() * 60;
    els.push(<rect key={`sk${x.toFixed(1)}`} x={x} y={top} width={bw} height={H - top} fill={t("#8E9DAE", 0.9)} />);
    if (p.night) els.push(...windowsGrid(`skw${x.toFixed(1)}`, r, p, x, top, bw, H - top, 1.2, 1.2, 1.6, "#000000", 0.3));
    x += bw + 1;
  }
  // 초고층 탑(가늘어지는 몸)
  const sx = 262;
  els.push(<path key="super" d={`M ${sx - 13} ${H} L ${sx - 7} 70 L ${sx - 1.5} 34 L ${sx + 1.5} 34 L ${sx + 7} 70 L ${sx + 13} ${H} Z`} fill={t("#A7B6C6", 0.7)} />);
  els.push(<path key="super-s" d={`M ${sx} 34 L ${sx + 1.5} 34 L ${sx + 7} 70 L ${sx + 13} ${H} L ${sx} ${H} Z`} fill={t("#7F90A3", 0.7)} opacity={0.6} />);
  els.push(<rect key="super-sp" x={sx - 0.5} y={14} width={1} height={20} fill={t("#C9D2DC", 0.7)} />);
  if (p.night) {
    els.push(<circle key="super-red" cx={sx} cy={15} r={1.5} fill="#FF4D4D" />);
    for (let y = 44; y < H; y += 3.2) if (r() < 0.6) els.push(<rect key={`spl${y.toFixed(1)}`} x={sx - 4 - (y - 40) * 0.03} y={y} width={8 + (y - 40) * 0.06} height={1} fill="#FFE2A6" opacity={0.7} />);
  }
  // 가운데 줄 건물들
  const backs: [number, number, number, string][] = [
    [58, 132, 30, "#C9C1B4"],
    [150, 104, 28, "#B7C4CF"],
    [300, 120, 34, "#D2C7B6"],
  ];
  backs.forEach(([bx, top, w, c], i) => {
    els.push(...block(`bk${i}`, bx, top, w, H, CITY_EYE, 0.05, t(mix(c, "#3A3A44", 0.3), 0.55), t(mix(c, "#FFFFFF", 0.3), 0.55)));
    els.push(<rect key={`bk${i}`} x={bx} y={top} width={w} height={H - top} fill={t(c, 0.55)} />);
    els.push(...windowsGrid(`bkw${i}`, r, p, bx + 2, top + 3, w - 4, H - top - 3, 2.4, 2.6, 1.8, t("#7E8E9E", 0.55), 0.45));
  });
  const mids: [number, number, number, string, "flat" | "slant" | "step" | "spire"][] = [
    [64, 156, 42, "#8FB2C9", "slant"],
    [108, 122, 38, "#9EB4C2", "step"],
    [148, 176, 48, "#7FA3BD", "flat"],
    [198, 138, 30, "#A9BFCC", "spire"],
    [282, 160, 50, "#86A9C2", "flat"],
  ];
  mids.forEach(([mx, top, w, c, crown], i) => els.push(...tower(`mid${i}`, r, p, t, mx, top, w, 0.35, c, crown)));
  // 돌로 지은 가운데 건물: 창이 하나하나 뚫린 벽
  for (const [i, bx, top, w, c] of [
    [0, 230, 190, 40, "#D9CFC0"],
    [1, 116, 214, 36, "#CDBFAE"],
  ] as const) {
    els.push(...block(`stn${i}`, bx, top, w, H, CITY_EYE, 0.08, t(mix(c, "#3A3A44", 0.32), 0.25), t(mix(c, "#FFFFFF", 0.3), 0.25)));
    els.push(<rect key={`stn${i}`} x={bx} y={top} width={w} height={H - top} fill={t(c, 0.25)} />);
    els.push(<rect key={`stnc${i}`} x={bx - 1} y={top - 2} width={w + 2} height={3} fill={t("#A99C8A", 0.25)} />);
    els.push(...windowsGrid(`stnw${i}`, r, p, bx + 2, top + 4, w - 4, H - top - 4, 3, 4, 2.6, t("#6D8193", 0.25), 0.55));
  }
  // 저 아래 깊은 길: 가로수와 차
  els.push(<rect key="street" x={0} y={290} width={W} height={10} fill={t("#5F646D", 0.2)} />);
  for (let i = 0; i < 18; i++) els.push(<circle key={`pt${i}`} cx={70 + i * 15} cy={289} r={3.4} fill={t("#5E9658", 0.2)} />);
  if (!p.night) for (let i = 0; i < 10; i++) els.push(<rect key={`sc${i}`} x={70 + r() * 260} y={292 + (i % 2) * 3.4} width={3.6} height={1.8} rx={0.6} fill={["#F4F4F4", "#3B4250", "#C9473F", "#5A7BB5"][i % 4]} />);
  if (p.night) for (let i = 0; i < 30; i++) els.push(<rect key={`str${i}`} x={r() * W} y={295 + (i % 2) * 2.4} width={4 + r() * 6} height={0.9} fill={i % 2 ? "#FF7563" : "#FFF1C2"} />);
  // 가까운 양옆 건물
  els.push(...tower("near-l", r, p, t, -6, 58, 70, 0, "#7A9BB4", "flat"));
  els.push(...tower("near-r", r, p, t, 336, 86, 70, 0, "#93AFC3", "slant"));
  if (p.night) els.push(<rect key="glow" x={0} y={220} width={W} height={80} fill="#FFB86B" opacity={0.08} />);
  return els;
}

// ── 해변 뷰(높은 층): 수평선과 섬, 깊은 바다에서 얕은 바다로, 흰 파도, 모래사장의 파라솔, 해변 길 ─────────────

function beach(id: string, p: Pal): ReactNode[] {
  const r = rng(37);
  const t = toner(p);
  const horizon = 92;
  const els = sky(id, p, horizon, r);
  // 섬과 배
  els.push(<path key="island" d={`M 12 ${horizon + 0.5} Q 26 ${horizon - 9} 44 ${horizon - 13} Q 58 ${horizon - 17} 70 ${horizon - 10} Q 82 ${horizon - 5} 96 ${horizon - 6} Q 112 ${horizon - 4} 124 ${horizon + 0.5} Z`} fill={t("#7D97A4", 0.85)} />);
  els.push(<path key="island2" d={`M 340 ${horizon + 0.5} Q 352 ${horizon - 5} 364 ${horizon - 4} Q 374 ${horizon - 3} 384 ${horizon + 0.5} Z`} fill={t("#8EA5B0", 0.9)} />);
  els.push(
    <defs key="sea-defs">
      <linearGradient id={`${id}-sea`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={mix(t("#2F6EA6", 0.3), p.sky[2], p.night ? 0.15 : 0.3)} />
        <stop offset="0.55" stopColor={t("#3D93BE")} />
        <stop offset="1" stopColor={t("#7CD2D2")} />
      </linearGradient>
    </defs>,
  );
  els.push(<rect key="sea" x={0} y={horizon} width={W} height={150} fill={`url(#${id}-sea)`} />);
  // 해·달 빛길
  const glintX = p.sun ? p.sun.x : p.night ? 318 : null;
  if (glintX !== null)
    for (let i = 0; i < 18; i++) {
      const y = horizon + 3 + i * 6.5;
      const w = 4 + i * 1.6 + r() * 8;
      els.push(<rect key={`gl${i}`} x={glintX - w / 2 + (r() - 0.5) * 8} y={y} width={w} height={1.4} fill={p.night ? "#F6EBC8" : p.sun!.c} opacity={0.5} />);
    }
  // 먼 배
  els.push(<path key="ship" d="M 180 104 L 204 104 L 201 108 L 183 108 Z" fill={t("#F1EFEA", 0.5)} />);
  els.push(<rect key="ship-c" x={186} y={100.6} width={9} height={3.4} fill={t("#E0DCD3", 0.5)} />);
  // 먼 바다의 잔물결(멀수록 작고 옅다)과 바닷가 앞의 파도 세 줄
  const shore = (x: number) => 224 + Math.sin(x / 60) * 6 + x * 0.05;
  for (let i = 0; i < 110; i++) {
    const y = horizon + 4 + Math.pow(r(), 1.3) * 100;
    const k = (y - horizon) / 110;
    els.push(<rect key={`rp${i}`} x={r() * W} y={y} width={2 + k * 9 + r() * 4} height={0.5 + k * 0.6} fill="#FFFFFF" opacity={0.16 + k * 0.25} />);
  }
  for (let i = 0; i < 3; i++) {
    const off = 26 - i * 10;
    let d = "";
    for (let x = -10; x <= W + 10; x += 10) {
      const y = shore(x) - off + Math.sin(x / 13 + i * 2) * 1.3;
      d += (x === -10 ? "M" : " L") + ` ${x} ${y}`;
    }
    els.push(<path key={`wv${i}`} d={d} fill="none" stroke="#FFFFFF" strokeWidth={1 + i * 0.6} opacity={0.4 + i * 0.18} strokeLinecap="round" strokeDasharray={i === 0 ? "26 14" : i === 1 ? "60 8" : undefined} />);
  }
  // 젖은 모래와 마른 모래, 하얀 거품
  let sd = `M -10 ${shore(-10)}`;
  for (let x = 10; x <= W + 10; x += 20) sd += ` L ${x} ${shore(x)}`;
  els.push(<path key="wet" d={`${sd} L ${W + 10} 300 L -10 300 Z`} fill={t("#D9C095")} />);
  let dd = `M -10 ${shore(-10) + 6}`;
  for (let x = 10; x <= W + 10; x += 20) dd += ` L ${x} ${shore(x) + 6}`;
  els.push(<path key="dry" d={`${dd} L ${W + 10} 300 L -10 300 Z`} fill={t("#F1DDB2")} />);
  let fd = "";
  for (let x = -10; x <= W + 10; x += 10) fd += (x === -10 ? "M" : " L") + ` ${x} ${shore(x) - 1 + Math.sin(x / 7) * 1.2}`;
  els.push(<path key="foam" d={fd} fill="none" stroke="#FFFFFF" strokeWidth={2.4} opacity={0.9} />);
  // 파라솔과 사람
  const pc = ["#E8584D", "#F2C14E", "#4D9BD6", "#58B38A", "#F28AB2", "#FFFFFF"];
  for (let i = 0; i < 26; i++) {
    const x = 8 + r() * (W - 16);
    const y = shore(x) + 12 + r() * 22;
    if (y > 258) continue;
    if (!p.night) els.push(<ellipse key={`ps${i}`} cx={x + 2} cy={y + 2.6} rx={4.2} ry={1.4} fill="#000000" opacity={0.12} />);
    els.push(<circle key={`pa${i}`} cx={x} cy={y} r={3.6} fill={t(pc[i % pc.length])} />);
    els.push(<path key={`pa-s${i}`} d={`M ${x - 3.6} ${y} A 3.6 3.6 0 0 1 ${x} ${y - 3.6} L ${x} ${y} Z`} fill="#FFFFFF" opacity={0.35} />);
  }
  for (let i = 0; i < 30; i++) {
    const x = r() * W;
    els.push(<circle key={`pp${i}`} cx={x} cy={shore(x) + 2 + r() * 30} r={0.9} fill={t(["#3B2C25", "#E8584D", "#4D9BD6"][i % 3])} />);
  }
  // 해변 길: 소나무 줄, 산책로, 도로
  els.push(<rect key="walk" x={0} y={262} width={W} height={8} fill={t("#D8CBB6")} />);
  for (let x = 4; x < W; x += 12 + r() * 6) {
    els.push(<ellipse key={`pine${x.toFixed(1)}`} cx={x} cy={268} rx={6} ry={4} fill={t("#4F8A5A")} />);
    els.push(<ellipse key={`pineh${x.toFixed(1)}`} cx={x - 1.5} cy={266.5} rx={3.6} ry={2.2} fill={t("#6CA66F")} />);
  }
  els.push(<rect key="road" x={0} y={274} width={W} height={13} fill={t("#7C828B")} />);
  for (let x = 0; x < W; x += 16) els.push(<rect key={`rl${x}`} x={x} y={280.2} width={8} height={0.8} fill="#FFFFFF" opacity={0.7} />);
  for (let i = 0; i < 8; i++) {
    const top = r() < 0.5;
    els.push(<rect key={`car${i}`} x={r() * W} y={top ? 275.6 : 282} width={6.4} height={3.2} rx={1} fill={p.night ? (top ? "#FFF1C2" : "#FF6B5A") : ["#F4F4F4", "#3B4250", "#C9473F", "#5A7BB5"][i % 4]} />);
  }
  // 아래 호텔 지붕
  els.push(<rect key="roof" x={0} y={288} width={W} height={12} fill={t("#C8C2B8")} />);
  for (let x = 0; x < W; x += 50) els.push(<rect key={`rf${x}`} x={x + 4} y={290} width={20} height={6} fill={t("#A9A49B")} />);
  if (p.night) for (let x = 6; x < W; x += 22) els.push(<circle key={`lamp${x}`} cx={x} cy={262} r={2} fill="#FFE0A0" opacity={0.9} />);
  return els;
}

// ── 논 뷰(낮은 층): 먼 산, 마을 지붕과 비닐하우스, 눈앞까지 이어지는 논, 전봇대 ─────────────

function paddy(id: string, p: Pal): ReactNode[] {
  const r = rng(51);
  const t = toner(p);
  const horizon = 150;
  const els = sky(id, p, horizon, r);
  const m1 = ridge(r, 104, 22, 18, horizon + 4, [[300, 26]]);
  els.push(<path key="m1" d={m1.d} fill={t("#8FA7B6", 0.8)} />);
  const m2 = ridge(r, 128, 14, 14, horizon + 4, [[90, 14]]);
  els.push(<path key="m2" d={m2.d} fill={t("#6E9A7A", 0.5)} />);
  // 마을: 나무, 지붕, 비닐하우스
  for (let i = 0; i < 16; i++) {
    const x = r() * W;
    els.push(<circle key={`vt${i}`} cx={x} cy={horizon - 2} r={5 + r() * 6} fill={t("#4F7F55", 0.4)} />);
  }
  const roofs = ["#4F7DB8", "#D9774A", "#4C5560", "#5A9E8F", "#4C5560"];
  for (let i = 0; i < 9; i++) {
    const x = 14 + i * 44 + r() * 14;
    const w = 16 + r() * 10;
    const y = horizon + 3;
    els.push(<rect key={`hw${i}`} x={x} y={y - 7} width={w} height={8} fill={t("#F1ECE2", 0.35)} />);
    if (p.night && r() < 0.6) els.push(<rect key={`hl${i}`} x={x + w * 0.3} y={y - 5} width={3} height={2.6} fill="#FFD68A" />);
    const rc = t(roofs[i % roofs.length], 0.35);
    els.push(<rect key={`hs${i}`} x={x} y={y - 7} width={w} height={2.2} fill="#2A2620" opacity={0.25} />);
    els.push(<rect key={`hsd${i}`} x={x + w - 3} y={y - 7} width={3} height={8} fill="#2A2620" opacity={0.14} />);
    els.push(<path key={`hr${i}`} d={`M ${x - 3} ${y - 6} Q ${x + w / 2} ${y - 9} ${x + w + 3} ${y - 6} L ${x + w - 1} ${y - 12} L ${x + 1} ${y - 12} Z`} fill={rc} />);
  }
  for (let i = 0; i < 3; i++) {
    const x = 120 + i * 30;
    els.push(<path key={`gh${i}`} d={`M ${x} ${horizon + 6} L ${x} ${horizon} Q ${x + 12} ${horizon - 9} ${x + 24} ${horizon} L ${x + 24} ${horizon + 6} Z`} fill={t("#EEF2F0", 0.35)} />);
    els.push(<path key={`ghl${i}`} d={`M ${x + 6} ${horizon + 6} L ${x + 6} ${horizon - 4} M ${x + 12} ${horizon + 6} L ${x + 12} ${horizon - 4.5} M ${x + 18} ${horizon + 6} L ${x + 18} ${horizon - 4}`} stroke={t("#C9D3CF", 0.35)} strokeWidth={0.6} />);
  }
  // 논: 멀수록 얇은 띠, 둑, 모 줄(소실점으로 모인다)
  const vp: [number, number] = [214, horizon];
  let y = horizon + 6;
  let k = 0;
  const greens = ["#9CC66A", "#8DBE5C", "#A8CF73", "#86B857"];
  while (y < H) {
    const hgt = 4 + (y - horizon) * 0.32;
    const near = (y - horizon) / (H - horizon);
    els.push(<rect key={`pd${k}`} x={0} y={y} width={W} height={hgt} fill={t(greens[k % greens.length], 0.4 - near * 0.4)} />);
    // 물이 비치는 논 하나
    if (k === 2) els.push(<rect key={`pdw${k}`} x={0} y={y + 1} width={W} height={hgt - 2} fill={mix(p.sky[2], t("#9CC66A"), 0.35)} opacity={0.75} />);
    els.push(<rect key={`lv${k}`} x={0} y={y + hgt - Math.max(0.8, hgt * 0.08)} width={W} height={Math.max(0.8, hgt * 0.08)} fill={t("#D9C9A0", 0.3 - near * 0.3)} />);
    if (near > 0.15)
      for (let i = -12; i <= 12; i++) {
        const xb = vp[0] + i * 34;
        const x0 = vp[0] + (xb - vp[0]) * ((y - horizon) / (H - horizon));
        const x1 = vp[0] + (xb - vp[0]) * ((y + hgt - horizon) / (H - horizon));
        els.push(<path key={`row${k}-${i}`} d={`M ${x0} ${y + 0.6} L ${x1} ${y + hgt - 1}`} stroke={t("#6E9F47")} strokeWidth={0.4 + near * 1.6} opacity={0.6} />);
      }
    y += hgt;
    k++;
  }
  // 농로
  els.push(<path key="farmroad" d={`M 300 ${H} L 238 ${horizon + 6} L 244 ${horizon + 6} L 336 ${H} Z`} fill={t("#D8C7A2", 0.1)} />);
  // 전봇대와 전깃줄
  const poles: [number, number, number][] = [
    [60, 168, 3.6],
    [150, 156, 2],
    [196, 152, 1.2],
  ];
  for (const [px, top, w] of poles) {
    const base = top + (top - horizon) * 6.5 + 10;
    els.push(<rect key={`pole${px}`} x={px - w / 2} y={top - (base - top) * 0.6} width={w} height={(base - top) * 1.6} fill={t("#7A6F64", 0.1)} />);
    els.push(<rect key={`arm${px}`} x={px - w * 3} y={top - (base - top) * 0.55} width={w * 6} height={w * 0.5} fill={t("#7A6F64", 0.1)} />);
  }
  els.push(<path key="wire" d="M 0 70 Q 30 88 60 74 Q 105 92 150 106 Q 173 113 196 118" fill="none" stroke={t("#4C4A48", 0.1)} strokeWidth={0.6} />);
  els.push(<path key="wire2" d="M 0 80 Q 30 98 60 84 Q 105 101 150 110 Q 173 116 196 120" fill="none" stroke={t("#4C4A48", 0.1)} strokeWidth={0.5} />);
  // 앞 풀숲
  for (let i = 0; i < 60; i++) {
    const x = r() * W;
    const h = 6 + r() * 12;
    els.push(<path key={`gr${i}`} d={`M ${x} ${H} q ${(r() - 0.5) * 6} ${-h / 2} ${(r() - 0.5) * 8} ${-h}`} stroke={t(r() < 0.5 ? "#5E9A45" : "#7DB35A")} strokeWidth={1.4} fill="none" />);
  }
  if (p.night) for (let i = 0; i < 14; i++) els.push(<circle key={`ff${i}`} cx={r() * W} cy={horizon + 20 + r() * 110} r={1} fill="#F4F79A" opacity={0.85} />);
  return els;
}

// ── 산 뷰(낮은 층): 겹겹이 물러나는 능선과 골짜기 안개, 소나무 숲, 능선의 정자, 앞마당 돌담과 소나무 가지 ─────────────

function mountain(id: string, p: Pal): ReactNode[] {
  const r = rng(67);
  const t = toner(p);
  const els = sky(id, p, 190, r);
  const fromLeft = !p.sun || p.sun.x < W / 2;
  els.push(
    <defs key="slope-defs">
      <linearGradient id={`${id}-slope`} x1={fromLeft ? "0" : "1"} y1="0" x2={fromLeft ? "1" : "0"} y2="0.35">
        <stop offset="0" stopColor="#FFFFFF" stopOpacity={p.night ? 0.03 : 0.16} />
        <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0" />
        <stop offset="1" stopColor="#0E1A14" stopOpacity={p.night ? 0.1 : 0.2} />
      </linearGradient>
    </defs>,
  );
  const layers: [number, number, string, number, [number, number][]][] = [
    [88, 18, "#A3B7CA", 0.95, [[250, 50]]],
    [118, 20, "#8DA9B5", 0.75, [[110, 30]]],
    [150, 18, "#709A87", 0.5, [[300, 16]]],
    [196, 14, "#4F7F62", 0.22, []],
  ];
  layers.forEach(([y0, amp, c, depth, peaks], i) => {
    const g = ridge(r, y0, amp, 14, H, peaks);
    els.push(<path key={`ml${i}`} d={g.d} fill={t(c, depth)} />);
    els.push(<path key={`mls${i}`} d={g.d} fill={`url(#${id}-slope)`} />);
    // 큰 산의 화강암 봉우리와 골
    if (i === 0) {
      const top = ridgeAt(g.pts, 250);
      els.push(<path key="rock" d={`M 232 ${top + 16} Q 240 ${top + 3} 250 ${top + 1} Q 259 ${top + 3} 266 ${top + 14} Q 256 ${top + 20} 244 ${top + 22} Z`} fill={t("#DADCDA", 0.75)} opacity={0.85} />);
      for (const [gx, gl] of [
        [214, 40],
        [282, 36],
        [180, 26],
      ] as const)
        els.push(<path key={`gully${gx}`} d={`M ${gx} ${ridgeAt(g.pts, gx) + 4} q ${(gx - 250) * 0.06} ${gl * 0.5} ${(gx - 250) * 0.14} ${gl}`} stroke={t("#7F97AA", 0.85)} strokeWidth={1.1} fill="none" opacity={0.35} />);
    }
    // 숲: 가까운 두 능선은 경사 전체에 나무 끝이 보인다
    if (i >= 2) {
      const step = i === 3 ? 6.5 : 4;
      const s0 = i === 3 ? 4.6 : 2.6;
      const greens = i === 3 ? ["#3F6E52", "#4B7B56", "#5C8C5E", "#35624A"] : ["#4E7E62", "#5C8A6A", "#678F6E"];
      for (let x = -4; x < W + 4; x += step) {
        const top = ridgeAt(g.pts, x);
        const bottom = i === 3 ? 262 : top + 26;
        for (let y = top; y < bottom; y += step * 0.8) {
          const xx = x + (r() - 0.5) * step;
          const sz = s0 * (0.8 + r() * 0.5) * (i === 3 ? 1 + (y - top) / 140 : 1);
          const c2 = t(greens[Math.floor(r() * greens.length)], depth * 0.7);
          els.push(
            r() < 0.55 ? (
              <path key={`ft${i}-${x.toFixed(1)}-${y.toFixed(1)}`} d={`M ${xx - sz * 0.75} ${y + sz * 0.7} L ${xx} ${y - sz * 1.2} L ${xx + sz * 0.75} ${y + sz * 0.7} Z`} fill={c2} />
            ) : (
              <circle key={`ft${i}-${x.toFixed(1)}-${y.toFixed(1)}`} cx={xx} cy={y} r={sz * 0.85} fill={c2} />
            ),
          );
        }
      }
    }
    // 골짜기 안개
    if (i < 3 && !p.night) els.push(<ellipse key={`mist${i}`} cx={80 + i * 120 + r() * 40} cy={y0 + 28} rx={130} ry={7} fill="#FFFFFF" opacity={p.sun && p.sun.x > 200 ? 0.55 : 0.3} />);
  });
  // 능선 위 정자
  const px = 300;
  const py = 152;
  els.push(
    <g key="pavilion" fill={t("#4C3A33", 0.4)}>
      <path d={`M ${px - 11} ${py - 6} Q ${px} ${py - 11} ${px + 11} ${py - 6} L ${px + 7} ${py - 12} L ${px - 7} ${py - 12} Z`} />
      <rect x={px - 7} y={py - 6} width={1.2} height={7} />
      <rect x={px + 5.8} y={py - 6} width={1.2} height={7} />
      <rect x={px - 8} y={py} width={16} height={1.4} />
    </g>,
  );
  // 앞마당: 풀밭과 돌담
  els.push(<rect key="lawn" x={0} y={258} width={W} height={42} fill={t("#7FAE5E")} />);
  for (let x = -6; x < W; x += 15) {
    const w = 12 + r() * 5;
    els.push(<rect key={`stone${x}`} x={x} y={262 + (r() - 0.5) * 2} width={w} height={9} rx={4} fill={t(r() < 0.5 ? "#B9B2A6" : "#A79F93")} />);
    els.push(<rect key={`stone2${x}`} x={x + 7} y={270 + (r() - 0.5) * 2} width={w} height={9} rx={4} fill={t(r() < 0.5 ? "#C4BDB1" : "#ACA498")} />);
  }
  // 마당의 소나무 한 그루: 굽은 줄기, 층층이 납작한 솔잎 뭉치
  els.push(<path key="pine-trunk" d="M 52 300 Q 46 250 58 214 Q 70 178 60 140 L 66 140 Q 78 180 66 216 Q 56 252 62 300 Z" fill={t("#7A5544")} />);
  els.push(<path key="pine-br" d="M 63 186 Q 86 176 108 182 M 60 158 Q 40 148 22 152" stroke={t("#7A5544")} strokeWidth={3} fill="none" />);
  for (const [cx, cy, rx, ry] of [
    [64, 132, 30, 11],
    [104, 176, 26, 9],
    [26, 148, 24, 9],
    [70, 206, 22, 8],
  ] as const) {
    els.push(<ellipse key={`pc${cx}-${cy}`} cx={cx} cy={cy} rx={rx} ry={ry} fill={t("#2F5E43")} />);
    els.push(<ellipse key={`pch${cx}-${cy}`} cx={cx - 3} cy={cy - 3} rx={rx * 0.7} ry={ry * 0.55} fill={t("#4A7F57")} />);
  }
  return els;
}

// ── 도로 뷰(낮은 층): 건너편 상가(간판·차양), 전봇대와 전깃줄, 버스 정류장, 차들, 이쪽 가로수와 가로등 ─────────────

function car(key: string, x: number, y: number, len: number, body: string, p: Pal, t: (c: string) => string, right: boolean): ReactNode {
  const h = len * 0.36;
  const glass = p.night ? "#2A3352" : t("#BFD6E6");
  return (
    <g key={key}>
      <rect x={x} y={y - h * 0.55} width={len} height={h * 0.55} rx={h * 0.16} fill={t(body)} />
      <path d={`M ${x + len * 0.2} ${y - h * 0.55} L ${x + len * 0.32} ${y - h} L ${x + len * 0.7} ${y - h} L ${x + len * 0.82} ${y - h * 0.55} Z`} fill={t(body)} />
      <path d={`M ${x + len * 0.25} ${y - h * 0.58} L ${x + len * 0.35} ${y - h * 0.92} L ${x + len * 0.49} ${y - h * 0.92} L ${x + len * 0.49} ${y - h * 0.58} Z M ${x + len * 0.52} ${y - h * 0.58} L ${x + len * 0.52} ${y - h * 0.92} L ${x + len * 0.67} ${y - h * 0.92} L ${x + len * 0.77} ${y - h * 0.58} Z`} fill={glass} />
      <circle cx={x + len * 0.22} cy={y} r={h * 0.2} fill="#2B2B30" />
      <circle cx={x + len * 0.78} cy={y} r={h * 0.2} fill="#2B2B30" />
      {p.night && <rect x={right ? x + len - 1.4 : x} y={y - h * 0.42} width={1.4} height={h * 0.16} fill="#FFF3C4" />}
      {p.night && <rect x={right ? x : x + len - 1.4} y={y - h * 0.42} width={1.4} height={h * 0.16} fill="#FF5A4A" />}
      {p.night && <path d={right ? `M ${x + len} ${y - h * 0.36} l 26 -4 l 0 10 Z` : `M ${x} ${y - h * 0.36} l -26 -4 l 0 10 Z`} fill="#FFF3C4" opacity={0.22} />}
    </g>
  );
}

function road(id: string, p: Pal): ReactNode[] {
  const r = rng(83);
  const t = toner(p);
  const els = sky(id, p, 120, r);
  // 건너편 상가 건물
  const blds: [number, number, number, string][] = [
    [-4, 58, 82, "#B8735C"],
    [78, 40, 74, "#E4D6BE"],
    [152, 70, 64, "#EDEBE6"],
    [216, 30, 90, "#9AA6B4"],
    [306, 62, 98, "#D9B48C"],
  ];
  const signs = ["#E6544A", "#2F7BC9", "#F2B33D", "#3FA36B", "#7A5BC4", "#EE7A3A"];
  blds.forEach(([x, top, w, c], i) => {
    els.push(<rect key={`b${i}`} x={x} y={top} width={w} height={206 - top} fill={t(c)} />);
    els.push(<rect key={`bc${i}`} x={x} y={top} width={w} height={3} fill={t(mix(c, "#000000", 0.18))} />);
    // 위층 창
    els.push(...windowsGrid(`bw${i}`, r, p, x + 4, top + 6, w - 8, 150 - top, 9, 10, 5, t("#AFC6D6"), 0.55));
    // 가로 간판
    const sc = signs[i % signs.length];
    els.push(<rect key={`sg${i}`} x={x + 4} y={152} width={w - 8} height={11} rx={1} fill={p.night ? mix(sc, "#FFFFFF", 0.25) : t(sc)} />);
    for (let k = 0; k < 3; k++) els.push(<rect key={`sgt${i}-${k}`} x={x + 10 + k * ((w - 20) / 3)} y={155.5} width={(w - 30) / 3} height={4} rx={1} fill="#FFFFFF" opacity={0.9} />);
    if (p.night) els.push(<rect key={`sgg${i}`} x={x} y={148} width={w} height={19} fill={sc} opacity={0.18} />);
    // 세로 간판
    if (i % 2 === 0) {
      els.push(<rect key={`vs${i}`} x={x + w - 9} y={top + 14} width={6} height={30} rx={1} fill={p.night ? mix(signs[(i + 2) % 6], "#FFFFFF", 0.3) : t(signs[(i + 2) % 6])} />);
      for (let k = 0; k < 4; k++) els.push(<rect key={`vst${i}-${k}`} x={x + w - 7.6} y={top + 17 + k * 6.6} width={3.2} height={4} fill="#FFFFFF" opacity={0.9} />);
    }
    // 1층 가게: 유리창과 차양
    els.push(<rect key={`sf${i}`} x={x + 4} y={170} width={w - 8} height={34} fill={p.night ? "#FFE1A8" : t("#9FBCCB")} opacity={p.night ? 0.9 : 1} />);
    els.push(<rect key={`sfd${i}`} x={x + w * 0.62} y={176} width={10} height={28} fill={p.night ? "#F4C77E" : t("#7FA2B5")} />);
    const aw = t(signs[(i + 3) % 6]);
    els.push(<rect key={`aws-sh${i}`} x={x + 4} y={173} width={w - 8} height={7} fill="#1B1F26" opacity={p.night ? 0.08 : 0.22} />);
    els.push(<path key={`aw${i}`} d={`M ${x + 2} 165 L ${x + w - 2} 165 L ${x + w + 2} 173 L ${x - 2} 173 Z`} fill={aw} />);
    for (let s = x + 2; s < x + w - 2; s += 8) els.push(<path key={`aws${i}-${s}`} d={`M ${s} 165 L ${s + 4} 165 L ${s + 4.6} 173 L ${s + 0.6} 173 Z`} fill="#FFFFFF" opacity={0.55} />);
  });
  // 건너편 보도·정류장·가로수·전봇대
  els.push(<rect key="sw" x={0} y={204} width={W} height={12} fill={t("#CBC2B3")} />);
  els.push(<rect key="curb" x={0} y={214} width={W} height={2} fill={t("#E2DCD1")} />);
  els.push(<rect key="curb-sh" x={0} y={216} width={W} height={3} fill="#15181D" opacity={0.25} />);
  for (let x = 0; x < W; x += 9) els.push(<rect key={`swl${x}`} x={x} y={204} width={0.5} height={12} fill={t("#B4AB9C")} />);
  els.push(<rect key="stop" x={236} y={176} width={44} height={2.4} fill={t("#4A5563")} />);
  els.push(<rect key="stopg" x={238} y={178} width={40} height={24} fill="#DDEFF7" opacity={0.35} />);
  els.push(<rect key="stopp" x={236} y={178} width={1.6} height={28} fill={t("#4A5563")} />);
  els.push(<rect key="stopp2" x={278} y={178} width={1.6} height={28} fill={t("#4A5563")} />);
  for (const tx of [40, 190, 350]) {
    if (!p.night) els.push(<ellipse key={`tsh${tx}`} cx={tx + 8} cy={212} rx={16} ry={2.6} fill="#1B1F26" opacity={0.2} />);
    els.push(<rect key={`tt${tx}`} x={tx - 1.6} y={174} width={3.2} height={36} fill={t("#7B5B45")} />);
    els.push(<circle key={`tc${tx}`} cx={tx} cy={164} r={15} fill={t("#6FA35C")} />);
    els.push(<circle key={`tc2${tx}`} cx={tx - 6} cy={158} r={9} fill={t("#8CBF6E")} />);
  }
  els.push(<rect key="upole" x={128} y={84} width={3.4} height={128} fill={t("#8C857D")} />);
  els.push(<rect key="uarm" x={118} y={92} width={24} height={2} fill={t("#8C857D")} />);
  for (const [d, w] of [
    ["M 0 96 Q 60 110 129 93 Q 260 112 400 90", 0.7],
    ["M 0 104 Q 70 118 129 95 Q 250 120 400 100", 0.6],
    ["M 0 88 Q 64 104 129 92 Q 220 104 400 82", 0.5],
  ] as const)
    els.push(<path key={d} d={d} fill="none" stroke={t("#3F3D3B")} strokeWidth={w} />);
  // 도로: 아스팔트, 중앙선 두 줄, 차선, 횡단보도
  els.push(<rect key="road" x={0} y={216} width={W} height={62} fill={t("#6C7079")} />);
  els.push(<rect key="center1" x={0} y={245.4} width={W} height={1.2} fill={t("#F2C23D")} />);
  els.push(<rect key="center2" x={0} y={247.8} width={W} height={1.2} fill={t("#F2C23D")} />);
  for (let x = 0; x < W; x += 24) {
    els.push(<rect key={`ln${x}`} x={x} y={230} width={13} height={1} fill="#FFFFFF" opacity={0.8} />);
    els.push(<rect key={`ln2${x}`} x={x + 8} y={263} width={13} height={1} fill="#FFFFFF" opacity={0.8} />);
  }
  for (let x = 20; x < 96; x += 9) els.push(<rect key={`cw${x}`} x={x} y={217} width={5} height={60} fill="#FFFFFF" opacity={0.85} />);
  // 차와 버스
  els.push(
    <g key="bus">
      <ellipse cx={256} cy={247} rx={50} ry={3} fill="#111418" opacity={0.3} />
      <rect x={210} y={222} width={92} height={22} rx={3} fill={t("#3FA35C")} />
      <rect x={210} y={238} width={92} height={4} fill={t("#2E7E46")} />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <rect key={k} x={216 + k * 14} y={226} width={11} height={8} rx={1} fill={p.night ? "#FFE6B0" : t("#BFD6E6")} />
      ))}
      <circle cx={228} cy={244} r={4} fill="#2B2B30" />
      <circle cx={286} cy={244} r={4} fill="#2B2B30" />
      {p.night && <rect x={300} y={232} width={2} height={3} fill="#FFF3C4" />}
    </g>,
  );
  for (const [cx2, cy2, len] of [
    [110, 242, 36],
    [330, 242, 34],
    [40, 274, 40],
    [250, 274, 38],
  ] as const)
    els.push(<ellipse key={`csh${cx2}`} cx={cx2 + len / 2} cy={cy2 + 2.6} rx={len * 0.56} ry={2.4} fill="#111418" opacity={0.3} />);
  els.push(car("c1", 110, 242, 36, "#F4F4F2", p, t, true));
  els.push(car("c2", 330, 242, 34, "#3B4250", p, t, true));
  els.push(car("c3", 40, 274, 40, "#C9473F", p, t, false));
  els.push(car("c4", 250, 274, 38, "#5A7BB5", p, t, false));
  // 이쪽 보도, 가로수 줄기와 잎, 가로등
  els.push(<rect key="nsw" x={0} y={278} width={W} height={22} fill={t("#D6CDBF")} />);
  for (let x = 0; x < W; x += 14) els.push(<rect key={`nswl${x}`} x={x} y={278} width={0.7} height={22} fill={t("#BFB6A8")} />);
  els.push(<rect key="lamp" x={300} y={40} width={3.6} height={260} fill={t("#5D6670")} />);
  els.push(<path key="lamph" d="M 301 44 Q 301 30 286 30 L 274 30" stroke={t("#5D6670")} strokeWidth={3} fill="none" />);
  els.push(<rect key="lampb" x={266} y={29} width={14} height={4} rx={2} fill={p.night ? "#FFE7A8" : t("#E9E4DA")} />);
  if (p.night) els.push(<path key="lampg" d="M 266 33 L 250 120 L 300 120 L 280 33 Z" fill="#FFE7A8" opacity={0.14} />);
  els.push(<rect key="ntr" x={372} y={0} width={10} height={300} fill={t("#6E5140")} />);
  for (let i = 0; i < 8; i++) els.push(<circle key={`nl${i}`} cx={360 + (i % 3) * 18} cy={8 + Math.floor(i / 3) * 20} r={16} fill={t(i % 2 ? "#5E9450" : "#76AD60")} />);
  return els;
}

const DRAW: Record<ViewKind, (id: string, p: Pal) => ReactNode[]> = { river, city, paddy, mountain, beach, road };

/** 풍경의 맨 아래 땅 색(유리가 풍경보다 아래까지 보일 때 이어 칠한다) */
const GROUND: Record<ViewKind, string> = { river: "#7F858E", city: "#5F646D", beach: "#C8C2B8", paddy: "#5E9A45", mountain: "#7FAE5E", road: "#D6CDBF" };

/** 창의 두께(벽 단위): 유리는 벽 안쪽으로 이만큼 들어가 있다 */
const DEPTH = 0.14;
/** 풍경 판을 유리보다 이만큼 크게 둔다: 방을 끌 때 풍경이 덜 움직여(시차) 가장자리가 드러나지 않게 */
const OVERSCAN = 1.5;

/**
 * 창 하나(벽 좌표의 유리 자리 x, y, w, h): 창의 두께(안쪽 옆면·창턱), 유리 너머의 풍경, 유리 안쪽 그늘과 반사, 창살.
 * 벽 그림은 벽의 기울기(src/room/iso.tsx 의 벽 틀)를 따라 비스듬히 그려지지만, 풍경은 그 기울기를 되돌려 화면에 똑바로 선다:
 * 창 너머 먼 곳은 벽과 함께 기울지 않는다. 벽 안쪽으로 들어간 방향은 오른쪽 벽이면 (+d, −d), 왼쪽 벽이면 (−d, −d)(벽 좌표)라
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
): ReactNode {
  const p = { ...PAL[phase] };
  const t = toner(p);
  const d = DEPTH;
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
  const screenW = gw * a;
  const sw = screenW * OVERSCAN;
  const sh = sw * 0.75;
  const ext = gh * dd + gw * Math.abs(b) + 20;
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
          <g className="win-parallax" data-mx={((sw - screenW) / 2).toFixed(2)} data-my={10}>
            <rect x={-sw / 2} y={-sh / 2 - ext} width={sw} height={ext + 1} fill={p.sky[0]} />
            <rect x={-sw / 2} y={sh / 2 - 1} width={sw} height={ext} fill={t(GROUND[kind])} />
            <g transform={`translate(${-sw / 2} ${-sh / 2}) scale(${sw / W})`}>{DRAW[kind](`${id}-${kind}`, p)}</g>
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
      <rect x={gx + gw / 2 - 0.02} y={y} width={0.04} height={gh} fill={frame} />
      <rect x={gx} y={y + gh / 2 - 0.02} width={gw} height={0.04} fill={frame} />
      <polygon points={jambPts} fill={jamb} />
      <polygon points={sillPts} fill={sill} />
    </g>
  );
}

/** 풍경만 따로(점검 화면) */
export function ViewArt({ kind, phase, id }: { kind: ViewKind; phase: Phase; id: string }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }}>
      {DRAW[kind](`${id}-${kind}`, { ...PAL[phase] })}
    </svg>
  );
}
