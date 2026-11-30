// 그때만 파는 물건의 그림: 시즌(12월 벽난로·양말 걸이, 1월 떡국 상·복주머니, 2월 초콜릿 분수·하트 깃발), 날씨 장수
// (우산꽂이·장화·무지개 모빌, 눈사람·썰매·눈꽃), 각인(글자 네온·기념일 달력), 집들이 트로피.
// 선은 다른 물건처럼 바탕색을 어둡게 한 색이다.

import type { ReactNode } from "react";
import { C, legs, shade, type Build, type WallDraw } from "../kit";

const ink = (c: string) => shade(c, -0.35);
const FONT = { fontFamily: "var(--font-sans), system-ui, sans-serif", fontWeight: 700 } as const;

/** 면 위(위가 +)에 바로 선 글자 */
const faceText = (x: number, y: number, size: number, fill: string, text: string): ReactNode => (
  <text x={x} y={-y} fontSize={size} textAnchor="middle" fill={fill} transform="scale(1,-1)" style={FONT}>
    {text}
  </text>
);

// ── 바닥 물건 ────────────────────────────────────────────────────

const fireplace: Build = (a, { night }) => {
  const STONE = "#E6D9C6";
  const MANTEL = "#A06C45";
  a.shadow({ d: 0.75 });
  a.box({ x: 0.06, y: 0, w: 1.88, d: 0.55, h: 1.18, c: STONE });
  a.box({ x: 0, y: 0, z: 1.18, w: 2, d: 0.68, h: 0.1, c: MANTEL });
  a.face(
    "y",
    0.55,
    { u: [0.06, 1.94], z: [0, 1.18] },
    <g>
      {[0.25, 0.5, 0.75, 1.0].map((z) => (
        <line key={z} x1={0.06} y1={z} x2={1.94} y2={z} stroke={shade(STONE, -0.12)} strokeWidth={0.012} />
      ))}
      <path d="M 0.5 0 L 0.5 0.55 Q 1 0.92 1.5 0.55 L 1.5 0 Z" fill="#3A2A22" stroke={ink(STONE)} strokeWidth={0.02} />
      <rect x={0.7} y={0.04} width={0.6} height={0.08} rx={0.03} fill="#7A4E32" />
      <rect x={0.78} y={0.11} width={0.44} height={0.07} rx={0.03} fill="#8E5C3B" />
      {night && <ellipse cx={1} cy={0.3} rx={0.42} ry={0.32} fill="#FFB347" opacity={0.28} />}
      <path d="M 0.82 0.15 C 0.8 0.32 0.92 0.36 0.9 0.5 C 1 0.42 1.02 0.3 1 0.2 C 1.08 0.3 1.12 0.4 1.1 0.56 C 1.2 0.44 1.22 0.28 1.16 0.15 Z" fill="#F7913D" />
      <path d="M 0.92 0.15 C 0.92 0.26 0.98 0.3 0.98 0.38 C 1.04 0.32 1.06 0.24 1.06 0.15 Z" fill="#FFE07A" />
    </g>,
  );
  a.dot(0.4, 0.3, 1.28, (sx, sy) => (
    <g>
      <rect x={sx - 4} y={sy - 9} width={8} height={9} rx={1.5} fill="#E24B48" stroke={ink("#E24B48")} strokeWidth={0.6} />
      <rect x={sx - 4} y={sy - 10.5} width={8} height={2.6} rx={1} fill="#fff" />
    </g>
  ));
  a.dot(1.62, 0.3, 1.28, (sx, sy) => (
    <g>
      <circle cx={sx} cy={sy - 5} r={4.2} fill="#3F7D4E" stroke={ink("#3F7D4E")} strokeWidth={0.6} />
      <circle cx={sx + 1.4} cy={sy - 6} r={1.1} fill="#E24B48" />
    </g>
  ));
};

const newyearTable: Build = (a) => {
  const LACQUER = "#8C3B30";
  a.shadow();
  legs(a, 0.12, 0.12, 0.8, 0.8, 0.3, shade(LACQUER, -0.2));
  a.box({ x: 0.06, y: 0.06, z: 0.3, w: 0.88, d: 0.88, h: 0.07, c: LACQUER });
  for (const [cx, cy] of [
    [0.32, 0.46],
    [0.66, 0.56],
  ]) {
    a.cyl({ cx, cy, z: 0.37, r: 0.14, h: 0.09, c: "#F3EEE6", top: "#FFFDF7", taper: -0.02 });
    a.dot(cx, cy, 0.46, (sx, sy) => (
      <g>
        <ellipse cx={sx} cy={sy} rx={6.6} ry={3.2} fill="#F7F0DE" />
        <ellipse cx={sx - 2} cy={sy - 0.4} rx={1.8} ry={0.9} fill="#fff" stroke="#E5DCC6" strokeWidth={0.3} />
        <ellipse cx={sx + 2.2} cy={sy + 0.4} rx={1.8} ry={0.9} fill="#fff" stroke="#E5DCC6" strokeWidth={0.3} />
        <path d={`M ${sx - 1} ${sy - 1.6} l 0.6 -0.4 l 0.7 0.5`} stroke="#3F7D4E" strokeWidth={0.6} fill="none" />
        <path d={`M ${sx - 2} ${sy - 4} q 1.6 -2 0 -4 q -1.6 -2 0 -4 M ${sx + 2} ${sy - 4} q 1.6 -2 0 -4 q -1.6 -2 0 -4`} fill="none" stroke="#fff" strokeWidth={0.8} opacity={0.7} strokeLinecap="round" />
      </g>
    ));
  }
  a.line([0.18, 0.75, 0.38], [0.42, 0.78, 0.38], "#C7A15A", 1.2);
};

const chocoFountain: Build = (a) => {
  const CHOCO = "#6B3F2A";
  a.shadow({ x: 0.14, y: 0.14, w: 0.72, d: 0.72 });
  a.cyl({ cx: 0.5, cy: 0.5, r: 0.34, h: 0.05, c: "#D9D4CC", top: "#EEEAE3" });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.05, r: 0.24, h: 0.14, c: CHOCO, top: shade(CHOCO, 0.1) });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.19, r: 0.04, h: 0.36, c: "#C9C2B8" });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.45, r: 0.17, h: 0.06, c: CHOCO, top: shade(CHOCO, 0.12) });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.7, r: 0.1, h: 0.05, c: CHOCO, top: shade(CHOCO, 0.14) });
  a.dot(0.5, 0.5, 0.75, (sx, sy) => (
    <g>
      <path d={`M ${sx - 2} ${sy} q -1 6 0 10 M ${sx + 2} ${sy} q 1 6 0 10`} stroke={CHOCO} strokeWidth={1.4} fill="none" />
      <circle cx={sx} cy={sy - 2.6} r={1.8} fill={shade(CHOCO, 0.1)} />
    </g>
  ));
  for (const [x, y] of [
    [0.2, 0.62],
    [0.32, 0.8],
    [0.74, 0.3],
    [0.8, 0.56],
    [0.62, 0.82],
  ])
    a.dot(x, y, 0.05, (sx, sy) => (
      <g>
        <path d={`M ${sx} ${sy + 2.2} C ${sx - 2.6} ${sy} ${sx - 2} ${sy - 2.4} ${sx} ${sy - 2} C ${sx + 2} ${sy - 2.4} ${sx + 2.6} ${sy} ${sx} ${sy + 2.2} Z`} fill="#E5484D" stroke={ink("#E5484D")} strokeWidth={0.4} />
        <path d={`M ${sx - 1.2} ${sy - 2.2} l 1.2 0.8 l 1.2 -0.8`} stroke="#4E9A5B" strokeWidth={0.7} fill="none" />
      </g>
    ));
};

const umbrellaStand: Build = (a) => {
  const BUCKET = "#4E7FB5";
  a.shadow({ x: 0.26, y: 0.26, w: 0.48, d: 0.48 });
  a.cyl({ cx: 0.5, cy: 0.5, r: 0.17, h: 0.46, c: BUCKET, top: "#2F4F72", taper: -0.02 });
  for (const [dx, c, h] of [
    [-0.06, "#F7D24A", 0.92],
    [0.07, "#F3A6B8", 0.82],
  ] as [number, string, number][])
    a.dot(0.5 + dx, 0.5 - dx, 0.42, (sx, sy) => {
      const top = sy - (h - 0.42) * 28;
      return (
        <g>
          <path d={`M ${sx} ${sy + 2} L ${sx - 3.4} ${top + 9} L ${sx} ${top} L ${sx + 3.4} ${top + 9} Z`} fill={c} stroke={ink(c)} strokeWidth={0.6} strokeLinejoin="round" />
          <path d={`M ${sx} ${top} l 0 -3 q 0 -3 3 -3`} stroke="#6B4A36" strokeWidth={1.1} fill="none" strokeLinecap="round" />
        </g>
      );
    }, 0.08, h - 0.42);
};

const rainBoots: Build = (a) => {
  const BOOT = "#F2C230";
  a.shadow({ x: 0.2, y: 0.25, w: 0.6, d: 0.5 });
  for (const [x, y] of [
    [0.36, 0.42],
    [0.6, 0.58],
  ])
    a.dot(x, y, 0, (sx, sy) => (
      <g>
        <path d={`M ${sx - 3} ${sy - 13} L ${sx + 2} ${sy - 13} L ${sx + 2} ${sy - 3} Q ${sx + 7} ${sy - 3} ${sx + 7} ${sy} L ${sx - 3} ${sy} Z`} fill={BOOT} stroke={ink(BOOT)} strokeWidth={0.7} strokeLinejoin="round" />
        <rect x={sx - 3.4} y={sy - 14} width={5.8} height={2} rx={0.8} fill={shade(BOOT, -0.1)} stroke={ink(BOOT)} strokeWidth={0.5} />
        <path d={`M ${sx - 3} ${sy - 0.6} L ${sx + 7} ${sy - 0.6}`} stroke="#5C4636" strokeWidth={1.2} />
      </g>
    ), 0.12, 0.4);
};

const snowman: Build = (a) => {
  const SNOW = "#FAFCFF";
  a.shadow({ x: 0.16, y: 0.16, w: 0.68, d: 0.68 });
  const ball = (z: number, r: number) =>
    a.dot(0.5, 0.5, z, (sx, sy) => <circle cx={sx} cy={sy - r} r={r} fill={SNOW} stroke="#BFD0DE" strokeWidth={0.8} />, r / 28, (r * 2) / 28);
  ball(0, 11.5);
  ball(0.62, 8.5);
  a.dot(0.5, 0.5, 1.12, (sx, sy) => (
    <g>
      <circle cx={sx} cy={sy - 6} r={6.4} fill={SNOW} stroke="#BFD0DE" strokeWidth={0.8} />
      <circle cx={sx - 2} cy={sy - 7} r={0.8} fill="#2E3438" />
      <circle cx={sx + 2.2} cy={sy - 7} r={0.8} fill="#2E3438" />
      <path d={`M ${sx} ${sy - 5.4} l 5 1 l -5 1 Z`} fill="#F28C38" />
      <rect x={sx - 6} y={sy - 0.6} width={12} height={2.4} rx={1} fill="#E24B48" />
      <rect x={sx + 2} y={sy + 1} width={2.4} height={5} rx={1} fill="#E24B48" />
      <rect x={sx - 4.4} y={sy - 16} width={8.8} height={5.6} rx={0.8} fill="#2E3438" />
      <rect x={sx - 6.4} y={sy - 11} width={12.8} height={1.6} rx={0.8} fill="#2E3438" />
    </g>
  ), 0.24, 0.3);
};

const sled: Build = (a) => {
  const WOOD = "#C98B54";
  a.shadow({ x: 0.1, y: 0.15, w: 0.8, d: 0.7 });
  a.line([0.2, 0.15, 0.06], [0.2, 0.85, 0.06], "#B84A3A", 2.2);
  a.line([0.8, 0.15, 0.06], [0.8, 0.85, 0.06], "#B84A3A", 2.2);
  a.dot(0.2, 0.12, 0.06, (sx, sy) => <path d={`M ${sx} ${sy} q -4 -2 -2 -6`} stroke="#B84A3A" strokeWidth={2.2} fill="none" strokeLinecap="round" />);
  a.dot(0.8, 0.12, 0.06, (sx, sy) => <path d={`M ${sx} ${sy} q -4 -2 -2 -6`} stroke="#B84A3A" strokeWidth={2.2} fill="none" strokeLinecap="round" />);
  for (const y of [0.22, 0.42, 0.62]) a.box({ x: 0.14, y, z: 0.16, w: 0.72, d: 0.14, h: 0.05, c: WOOD });
  a.line([0.5, 0.1, 0.24], [0.5, -0.05, 0.4], "#7A5A44", 1);
};

const trophy: Build = (a, { engrave }) => {
  const GOLD = "#E2B23C";
  const BASE = "#5C4636";
  a.shadow({ x: 0.2, y: 0.2, w: 0.6, d: 0.6 });
  a.box({ x: 0.24, y: 0.24, w: 0.52, d: 0.52, h: 0.22, c: BASE });
  a.face("y", 0.76, { u: [0.28, 0.72], z: [0.04, 0.18] }, (
    <g>
      <rect x={0.3} y={0.05} width={0.4} height={0.12} rx={0.02} fill="#E9D9A6" />
      {faceText(0.5, 0.08, 0.06, "#5C4636", (engrave?.text ?? "집들이").slice(0, 10))}
    </g>
  ));
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.22, r: 0.05, h: 0.2, c: GOLD });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.42, r: 0.11, h: 0.36, c: GOLD, top: "#C89A2A", taper: -0.08 });
  for (const s of [-1, 1])
    a.dot(0.5 + s * 0.17, 0.5 - s * 0.17, 0.66, (sx, sy) => <path d={`M ${sx} ${sy - 4} q ${s * 6} 0 ${s * 4} 6 q ${-s * 1} 2 ${-s * 4} 1`} stroke={ink(GOLD)} strokeWidth={1.4} fill="none" />);
  a.dot(0.5, 0.5, 0.8, (sx, sy) => <path d={`M ${sx} ${sy - 7} l 1.2 2.6 l 2.8 0.2 l -2.2 1.8 l 0.8 2.8 l -2.6 -1.6 l -2.6 1.6 l 0.8 -2.8 l -2.2 -1.8 l 2.8 -0.2 Z`} fill="#FFF1B8" stroke={ink(GOLD)} strokeWidth={0.4} />);
};

export const BUILDS: Record<string, Build> = {
  fireplace,
  newyear_table: newyearTable,
  choco_fountain: chocoFountain,
  umbrella_stand: umbrellaStand,
  rain_boots: rainBoots,
  snowman,
  sled,
  trophy,
};

// ── 벽 장식 ──────────────────────────────────────────────────────

const heartD = (cx: number, cy: number, s: number) =>
  `M ${cx} ${cy + s * 0.9} C ${cx - s * 1.4} ${cy - s * 0.1} ${cx - s * 0.7} ${cy - s * 1.2} ${cx} ${cy - s * 0.45} C ${cx + s * 0.7} ${cy - s * 1.2} ${cx + s * 1.4} ${cy - s * 0.1} ${cx} ${cy + s * 0.9} Z`;

export const WALLS: Record<string, WallDraw> = {
  wall_stocking: (u) => {
    const sock = (x: number, c: string) => (
      <g>
        <path d={`M ${x} 0.8 L ${x} 1.28 Q ${x} 1.42 ${x + 0.14} 1.42 L ${x + 0.26} 1.42 Q ${x + 0.32} 1.36 ${x + 0.26} 1.3 L ${x + 0.18} 1.24 L ${x + 0.18} 0.8 Z`} fill={c} stroke={ink(c)} strokeWidth={0.012} strokeLinejoin="round" />
        <rect x={x - 0.02} y={0.74} width={0.22} height={0.1} rx={0.03} fill="#FFFFFF" stroke="#D8D8D8" strokeWidth={0.008} />
      </g>
    );
    return (
      <g>
        <path d={`M ${u + 0.08} 0.66 Q ${u + 0.5} 0.74 ${u + 0.92} 0.66`} fill="none" stroke="#7A5A44" strokeWidth={0.014} />
        {sock(u + 0.22, "#D9443C")}
        {sock(u + 0.6, "#3F7D4E")}
      </g>
    );
  },

  wall_lucky: (u) => {
    const RED = "#C9353A";
    const cx = u + 0.5;
    return (
      <g>
        <line x1={cx} y1={0.5} x2={cx} y2={0.82} stroke="#7A5A44" strokeWidth={0.012} />
        <path d={`M ${cx - 0.12} 0.86 Q ${cx} 0.8 ${cx + 0.12} 0.86 Q ${cx + 0.34} 1.06 ${cx + 0.3} 1.34 Q ${cx} 1.5 ${cx - 0.3} 1.34 Q ${cx - 0.34} 1.06 ${cx - 0.12} 0.86 Z`} fill={RED} stroke={ink(RED)} strokeWidth={0.012} />
        <path d={`M ${cx - 0.14} 0.88 Q ${cx} 0.96 ${cx + 0.14} 0.88`} fill="none" stroke="#F2C230" strokeWidth={0.02} />
        <circle cx={cx} cy={1.17} r={0.1} fill="none" stroke="#F2C230" strokeWidth={0.018} />
        <circle cx={cx} cy={1.17} r={0.04} fill="#F2C230" />
        <path d={`M ${cx - 0.05} 0.92 l -0.04 0.26 M ${cx + 0.05} 0.92 l 0.04 0.26`} stroke="#F2C230" strokeWidth={0.012} />
      </g>
    );
  },

  wall_heart_banner: (u) => {
    const y0 = 0.6;
    const hearts = Array.from({ length: 7 }, (_, i) => u + 0.18 + i * 0.27);
    return (
      <g>
        <path d={`M ${u + 0.06} ${y0} Q ${u + 1} ${y0 + 0.24} ${u + 1.94} ${y0}`} fill="none" stroke="#9E6B4F" strokeWidth={0.012} />
        {hearts.map((x, i) => {
          const t = (x - u - 0.06) / 1.88;
          const y = y0 + 0.48 * t * (1 - t) + 0.12;
          const c = i % 2 ? "#F58BA6" : "#E5486E";
          return <path key={i} d={heartD(x, y, 0.08)} fill={c} stroke={ink(c)} strokeWidth={0.008} />;
        })}
      </g>
    );
  },

  wall_rainbow: (u) => {
    const cx = u + 0.5;
    const colors = ["#E5484D", "#F28C38", "#F2C230", "#5DB37E", "#4E7FB5", "#7A6BC4"];
    return (
      <g fill="none">
        <line x1={cx} y1={0.45} x2={cx} y2={0.7} stroke="#7A5A44" strokeWidth={0.01} />
        {colors.map((c, i) => (
          <path key={c} d={`M ${cx - 0.4 + i * 0.045} 1.25 A ${0.4 - i * 0.045} ${0.4 - i * 0.045} 0 0 1 ${cx + 0.4 - i * 0.045} 1.25`} stroke={c} strokeWidth={0.045} strokeLinecap="round" />
        ))}
        <ellipse cx={cx - 0.36} cy={1.27} rx={0.12} ry={0.07} fill="#FFFFFF" stroke="#C9D6E0" strokeWidth={0.008} />
        <ellipse cx={cx + 0.36} cy={1.27} rx={0.12} ry={0.07} fill="#FFFFFF" stroke="#C9D6E0" strokeWidth={0.008} />
        {[0.12, 0.24].map((d) => (
          <path key={d} d={`M ${cx - 0.2 + d} 1.36 l 0 0.08`} stroke="#7FB8E6" strokeWidth={0.014} strokeLinecap="round" />
        ))}
      </g>
    );
  },

  wall_snowflake: (u) => {
    const [cx, cy, r] = [u + 0.5, 1.05, 0.34];
    const arms = Array.from({ length: 6 }, (_, i) => (i * Math.PI) / 3);
    return (
      <g stroke="#8EC3E6" strokeLinecap="round" fill="none">
        {arms.map((t, i) => {
          const [ex, ey] = [cx + Math.sin(t) * r, cy - Math.cos(t) * r];
          const [mx, my] = [cx + Math.sin(t) * r * 0.6, cy - Math.cos(t) * r * 0.6];
          const side = (d: number) => [mx + Math.sin(t + d) * 0.1, my - Math.cos(t + d) * 0.1];
          const [lx, ly] = side(-0.8);
          const [rx, ry] = side(0.8);
          return (
            <g key={i}>
              <line x1={cx} y1={cy} x2={ex} y2={ey} strokeWidth={0.035} />
              <line x1={mx} y1={my} x2={lx} y2={ly} strokeWidth={0.026} />
              <line x1={mx} y1={my} x2={rx} y2={ry} strokeWidth={0.026} />
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r={0.05} fill="#DCEFFA" strokeWidth={0.02} />
      </g>
    );
  },

  wall_neon_text: (u, { night, engrave }) => {
    const text = (engrave?.text ?? "우리 둘").slice(0, 8);
    const size = text.length > 5 ? 0.24 : 0.3;
    const glow = night ? "#FF7AB6" : "#F29BC0";
    return (
      <g>
        <rect x={u + 0.1} y={0.72} width={1.8} height={0.66} rx={0.06} fill="rgba(255,255,255,.22)" stroke="rgba(120,120,130,.3)" strokeWidth={0.012} />
        <path d={`M ${u + 1} 1.38 C ${u + 1.02} 1.6 ${u + 1.3} 1.56 ${u + 1.32} 1.8 L ${u + 1.32} 2.18`} fill="none" stroke={C.slate} strokeWidth={0.014} />
        {night && (
          <text x={u + 1} y={1.16} fontSize={size} textAnchor="middle" fill="none" stroke="#FF5C9D" strokeWidth={0.12} opacity={0.22} style={FONT}>
            {text}
          </text>
        )}
        <text x={u + 1} y={1.16} fontSize={size} textAnchor="middle" fill="none" stroke={glow} strokeWidth={0.05} style={FONT}>
          {text}
        </text>
        <text x={u + 1} y={1.16} fontSize={size} textAnchor="middle" fill="none" stroke={night ? "#FFF0F6" : "#FBD9E6"} strokeWidth={0.016} style={FONT}>
          {text}
        </text>
      </g>
    );
  },

  wall_calendar_date: (u, { now, engrave }) => {
    const date = engrave?.date && /^\d{4}-\d{2}-\d{2}$/.test(engrave.date) ? engrave.date : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const [, m, d] = date.split("-").map(Number);
    const label = (engrave?.label ?? "우리의 날").slice(0, 8);
    const [x0, w, top] = [u + 0.2, 0.6, 0.6];
    return (
      <g>
        <path d={`M ${u + 0.3} ${top} L ${u + 0.5} 0.44 L ${u + 0.7} ${top}`} fill="none" stroke={C.woodDark} strokeWidth={0.012} />
        <circle cx={u + 0.5} cy={0.44} r={0.025} fill={C.slate} />
        <rect x={x0} y={top} width={w} height={1.02} fill={C.white} stroke="#CFCAC0" strokeWidth={0.012} />
        <rect x={x0} y={top} width={w} height={0.2} fill="#E5486E" />
        <text x={x0 + w / 2} y={top + 0.15} fontSize={0.12} textAnchor="middle" fill="#fff" style={FONT}>
          {m}월
        </text>
        <circle cx={x0 + w / 2} cy={top + 0.52} r={0.21} fill="none" stroke="#E5486E" strokeWidth={0.02} />
        <text x={x0 + w / 2} y={top + 0.6} fontSize={0.24} textAnchor="middle" fill="#2E3438" style={FONT}>
          {d}
        </text>
        <text x={x0 + w / 2} y={top + 0.9} fontSize={0.075} textAnchor="middle" fill="#6B6460" style={FONT}>
          {label}
        </text>
        <rect x={x0 - 0.01} y={top - 0.03} width={w + 0.02} height={0.06} rx={0.015} fill={C.slate} />
      </g>
    );
  },
};
