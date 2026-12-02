// 둘이 사는 둥지에 더한 물건 그림: 우편함, 사진 액자, 기념일 선물(풍선 다발, 기념 케이크, 추억 나무), 창밖 날씨.
// 바닥 물건은 돌리지 않은 방향의 모형 좌표에 쌓는다(등은 y = 0, 앞은 +y). 벽 장식은 벽 좌표(u 는 벽을 따라, 세로는 위에서 아래로).

import type { ReactNode } from "react";
import type { Sky } from "../../../shared/places";
import { C, shade, type Art, type Build, type DrawCtx, type WallDraw } from "../kit";
import { EDGE } from "../iso";

const K = Math.SQRT2 * 28;
const RED = "#E0625A";
const PINK = "#F3A6B4";

/** 둥근 물건 아래의 옅은 그림자 */
function roundShadow(a: Art, cx: number, cy: number, r: number) {
  a.add([cx - r, cy - r, 0, cx + r, cy + r, 0], (v) => {
    const [x, y] = v.p(cx, cy);
    return <ellipse cx={x} cy={y} rx={r * K} ry={(r * K) / 2} fill="rgba(40,30,20,0.16)" />;
  });
}

/** 하트 하나(화면 좌표, 가운데 (x, y), 너비 s) */
function heartPath(x: number, y: number, s: number) {
  const k = s / 2;
  return `M ${x} ${y + k * 0.9} C ${x - k * 1.4} ${y - k * 0.1} ${x - k * 0.7} ${y - k * 1.2} ${x} ${y - k * 0.45} C ${x + k * 0.7} ${y - k * 1.2} ${x + k * 1.4} ${y - k * 0.1} ${x} ${y + k * 0.9} Z`;
}

// ── 우편함 ───────────────────────────────────────────────────────

const mailbox: Build = (a, { flag }) => {
  roundShadow(a, 0.5, 0.5, 0.3);
  a.box({ x: 0.45, y: 0.45, w: 0.1, d: 0.1, h: 0.62, c: C.woodDark });
  a.box({ x: 0.24, y: 0.2, z: 0.62, w: 0.52, d: 0.6, h: 0.3, c: C.eggDeep });
  a.box({ x: 0.27, y: 0.2, z: 0.92, w: 0.46, d: 0.6, h: 0.07, c: shade(C.egg, -0.04) });
  a.face(
    "y",
    0.8,
    { u: [0.3, 0.7], z: [0.66, 0.9] },
    <g>
      <rect x={0.34} y={0.8} width={0.32} height={0.04} rx={0.015} fill={shade(C.eggDeep, -0.5)} />
      <path d={heartPath(0.5, 0.71, 0.08)} fill={C.white} opacity={0.9} />
    </g>,
  );
  // 깃발: 오른쪽 옆면에 붙는다. 새 소식이 있으면 선다.
  if (flag) {
    a.line([0.79, 0.36, 0.7], [0.79, 0.36, 1.18], C.ink, 1.1);
    a.add([0.79, 0.36, 0.98, 0.8, 0.62, 1.18], (v) => (
      <polygon points={v.pts([[0.79, 0.36, 1.18], [0.79, 0.62, 1.12], [0.79, 0.36, 1.02]])} fill={RED} stroke={shade(RED, -0.3)} strokeWidth={0.5} />
    ));
  } else {
    a.line([0.79, 0.36, 0.72], [0.79, 0.68, 0.72], C.ink, 1.1);
    a.add([0.79, 0.6, 0.7, 0.8, 0.7, 0.82], (v) => (
      <polygon points={v.pts([[0.79, 0.68, 0.72], [0.79, 0.62, 0.84], [0.79, 0.56, 0.72]])} fill={shade(RED, -0.15)} />
    ));
  }
};

// ── 풍선 다발 ────────────────────────────────────────────────────

const BALLOONS: [number, number, number, string][] = [
  [0.32, 0.46, 1.95, C.blush],
  [0.62, 0.36, 2.1, C.straw],
  [0.66, 0.66, 1.78, C.egg],
  [0.38, 0.72, 1.62, "#B8A6E0"],
];

const balloons: Build = (a, { on }) => {
  roundShadow(a, 0.5, 0.56, 0.22);
  a.box({ x: 0.36, y: 0.42, w: 0.28, d: 0.28, h: 0.2, c: C.blush });
  a.box({ x: 0.36, y: 0.42, z: 0.2, w: 0.28, d: 0.28, h: 0.03, c: C.white });
  for (const [x, y, z, c] of BALLOONS) {
    a.line([0.5, 0.56, 0.23], [x, y, z - 0.18], "rgba(90,80,70,.55)", 0.5);
    a.dot(
      x,
      y,
      z,
      (sx, sy) => (
        // 켜면 풍선이 하나씩 둥실둥실 흔들린다
        <g className={on ? "fx-bob" : undefined} style={on ? { animationDelay: `${(x + y) * 0.8}s` } : undefined}>
          <ellipse cx={sx} cy={sy} rx={6.4} ry={7.6} fill={c} stroke={shade(c, -0.3)} strokeWidth={EDGE} />
          <ellipse cx={sx - 2.2} cy={sy - 2.6} rx={1.5} ry={2.4} fill="#fff" opacity={0.55} />
          <path d={`M ${sx - 1.2} ${sy + 7.4} L ${sx + 1.2} ${sy + 7.4} L ${sx} ${sy + 5.8} Z`} fill={shade(c, -0.2)} />
        </g>
      ),
      0.14,
      0.28,
    );
  }
};

// ── 기념 케이크 ──────────────────────────────────────────────────

const cakeStand: Build = (a, { on }) => {
  roundShadow(a, 0.5, 0.5, 0.36);
  a.cyl({ cx: 0.5, cy: 0.5, r: 0.07, h: 0.5, c: C.woodLight });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.5, r: 0.36, h: 0.05, c: C.white });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.55, r: 0.28, h: 0.22, c: "#FBEFE6", top: C.white });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.77, r: 0.18, h: 0.16, c: PINK, top: shade(PINK, 0.3) });
  for (const [x, y] of [
    [0.32, 0.58],
    [0.6, 0.72],
    [0.72, 0.44],
  ])
    a.dot(x, y, 0.77, (sx, sy) => <circle cx={sx} cy={sy - 1.5} r={2.1} fill={RED} stroke={shade(RED, -0.3)} strokeWidth={0.5} />, 0.04);
  for (const [x, y] of [
    [0.44, 0.48],
    [0.56, 0.54],
  ]) {
    a.line([x, y, 0.93], [x, y, 1.08], C.white, 1.6);
    a.dot(
      x,
      y,
      1.08,
      (sx, sy) => (
        // 초: 켜면 불꽃이 일렁이고 빛이 번진다, 끄면 심지만
        on ? (
          <g>
            <circle cx={sx} cy={sy - 2.4} r={5} fill="#FFE3A3" opacity={0.45} />
            <path className="fx-flicker" d={`M ${sx} ${sy - 4.6} C ${sx + 1.6} ${sy - 2.6} ${sx + 1.2} ${sy - 0.8} ${sx} ${sy - 0.6} C ${sx - 1.2} ${sy - 0.8} ${sx - 1.6} ${sy - 2.6} ${sx} ${sy - 4.6} Z`} fill="#FFC44D" />
          </g>
        ) : (
          <line x1={sx} y1={sy} x2={sx} y2={sy - 1.6} stroke="#3A2E2A" strokeWidth={EDGE} strokeLinecap="round" />
        )
      ),
      0.03,
      0.1,
    );
  }
};

// ── 추억 나무 ────────────────────────────────────────────────────

const memoryTree: Build = (a, { on }) => {
  roundShadow(a, 0.5, 0.5, 0.36);
  a.cyl({ cx: 0.5, cy: 0.5, r: 0.2, h: 0.28, c: "#D58B6A", taper: -0.03 });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.28, r: 0.18, h: 0.03, c: C.soil });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.3, r: 0.05, h: 0.85, c: C.woodDark, taper: 0.015 });
  const blobs: [number, number, number, number][] = [
    [0.5, 0.5, 1.5, 15],
    [0.32, 0.58, 1.34, 10],
    [0.7, 0.42, 1.36, 10],
    [0.5, 0.62, 1.78, 11],
  ];
  for (const [x, y, z, r] of blobs)
    a.dot(x, y, z, (sx, sy) => <circle cx={sx} cy={sy} r={r} fill={C.leaf} stroke={C.leafDark} strokeWidth={EDGE} />, r / K, r / 28);
  const hearts: [number, number, number][] = [
    [0.4, 0.66, 1.34],
    [0.64, 0.6, 1.58],
    [0.52, 0.72, 1.78],
    [0.3, 0.6, 1.62],
  ];
  hearts.forEach(([x, y, z], i) =>
    a.dot(
      x,
      y,
      z,
      (sx, sy) => (
        <g>
          {on && <circle className="fx-pulse" cx={sx} cy={sy} r={4.5} fill="#FFD1DA" opacity={0.5} />}
          <line x1={sx} y1={sy - 6} x2={sx} y2={sy - 2.6} stroke="rgba(80,60,40,.5)" strokeWidth={0.5} />
          <path d={heartPath(sx, sy, 5.4)} fill={i % 2 ? RED : PINK} stroke={shade(RED, -0.3)} strokeWidth={0.4} />
        </g>
      ),
      0.06,
      0.12,
    ),
  );
};

// ── 사진 액자 ────────────────────────────────────────────────────

/** 손님에게 보이는 흐린 사진: 안에 무엇이 있는지 알 수 없는 색 번짐 */
function blurred(id: string, x: number, y: number, w: number, h: number): ReactNode {
  return (
    <g>
      <defs>
        <radialGradient id={`ph-a-${id}`} cx="0.3" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#F6D9C8" />
          <stop offset="1" stopColor="#CFE0E6" />
        </radialGradient>
      </defs>
      <rect x={x} y={y} width={w} height={h} fill={`url(#ph-a-${id})`} />
      <ellipse cx={x + w * 0.38} cy={y + h * 0.62} rx={w * 0.18} ry={h * 0.26} fill="#E9B9A6" opacity={0.55} />
      <ellipse cx={x + w * 0.64} cy={y + h * 0.6} rx={w * 0.17} ry={h * 0.25} fill="#B9CBD8" opacity={0.6} />
      <rect x={x} y={y} width={w} height={h} fill="rgba(255,255,255,.35)" />
    </g>
  );
}

const wallPhoto: WallDraw = (u, ctx) => {
  const [x, y, w, h] = [u + 0.24, 0.78, 0.52, 0.66];
  return (
    <g>
      <rect x={u + 0.16} y={0.7} width={0.68} height={0.82} rx={0.03} fill={C.woodLight} stroke={C.woodDark} strokeWidth={0.02} />
      <rect x={x - 0.02} y={y - 0.02} width={w + 0.04} height={h + 0.04} fill={C.white} />
      {ctx.photo ? (
        <image href={ctx.photo} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" />
      ) : ctx.blur ? (
        blurred(ctx.id, x, y, w, h)
      ) : (
        <g>
          <rect x={x} y={y} width={w} height={h} fill={C.linen} />
          <path d={heartPath(u + 0.5, 1.1, 0.16)} fill={C.blush} opacity={0.75} />
        </g>
      )}
      <path d={`M ${u + 0.38} 0.7 L ${u + 0.5} 0.56 L ${u + 0.62} 0.7`} fill="none" stroke={C.woodDark} strokeWidth={0.015} />
      <circle cx={u + 0.5} cy={0.56} r={0.025} fill={C.woodDark} />
    </g>
  );
};

// ── 창밖 날씨 ────────────────────────────────────────────────────

/** 창유리(벽 좌표의 사각형) 안에 날씨를 덧그린다: 구름, 비, 눈, 안개, 번개. 맑으면 아무것도 없다. */
export function weatherPane(ctx: DrawCtx, key: string, x: number, y: number, w: number, h: number, round = false): ReactNode {
  const sky: Sky | undefined = ctx.weather;
  if (!sky || sky === "clear") return null;
  const id = `wx-${ctx.id}-${key}-${Math.round(x * 100)}`;
  const dark = sky === "storm" ? 0.42 : sky === "rain" ? 0.26 : sky === "snow" ? 0.12 : sky === "fog" ? 0 : 0.18;
  const drops = sky === "rain" || sky === "storm";
  const cloud = (cx: number, cy: number, s: number, o: number) => (
    <g fill={ctx.night ? "#6B7290" : "#F4F6F8"} opacity={o}>
      <ellipse cx={cx} cy={cy} rx={0.3 * s} ry={0.1 * s} />
      <ellipse cx={cx - 0.12 * s} cy={cy - 0.06 * s} rx={0.14 * s} ry={0.1 * s} />
      <ellipse cx={cx + 0.1 * s} cy={cy - 0.08 * s} rx={0.17 * s} ry={0.12 * s} />
    </g>
  );
  return (
    <g>
      <defs>
        <clipPath id={id}>{round ? <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} /> : <rect x={x} y={y} width={w} height={h} />}</clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        {dark > 0 && <rect x={x} y={y} width={w} height={h} fill={`rgba(70,80,96,${dark})`} />}
        {cloud(x + w * 0.3, y + h * 0.22, Math.min(w, 1.4), 0.95)}
        {cloud(x + w * 0.76, y + h * 0.36, Math.min(w, 1.4) * 0.8, 0.85)}
        {sky === "fog" && (
          <g fill="#fff">
            {[0.3, 0.52, 0.74].map((t) => (
              <rect key={t} x={x} y={y + h * t} width={w} height={h * 0.1} opacity={0.55} />
            ))}
            <rect x={x} y={y} width={w} height={h} opacity={0.25} />
          </g>
        )}
        {drops && (
          <g className="wx-fall" stroke={ctx.night ? "#A8B8D8" : "#E8F2FA"} strokeWidth={0.018} strokeLinecap="round">
            {Array.from({ length: 28 }, (_, i) => {
              const dx = x + ((i * 0.37) % 1) * w;
              const dy = y - h + ((i * 0.61) % 1) * h * 2;
              return <line key={i} x1={dx} y1={dy} x2={dx - 0.05} y2={dy + 0.16} />;
            })}
          </g>
        )}
        {sky === "snow" && (
          <g className="wx-snow" fill="#fff">
            {Array.from({ length: 22 }, (_, i) => (
              <circle key={i} cx={x + ((i * 0.43) % 1) * w} cy={y - h + ((i * 0.57) % 1) * h * 2} r={0.022 + (i % 3) * 0.008} />
            ))}
          </g>
        )}
        {sky === "storm" && <path d={`M ${x + w * 0.62} ${y + h * 0.18} l -0.1 0.24 l 0.08 0 l -0.12 0.28 l 0.2 -0.32 l -0.08 0 l 0.08 -0.2 Z`} fill="#FFE27A" className="wx-flash" />}
      </g>
    </g>
  );
}

export const BUILDS: Record<string, Build> = {
  mailbox,
  balloons,
  cake_stand: cakeStand,
  memory_tree: memoryTree,
};

export const WALLS: Record<string, WallDraw> = {
  wall_photo: wallPhoto,
};
