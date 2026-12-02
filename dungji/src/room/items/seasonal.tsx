// 그때만 파는 물건의 그림: 시즌(12월 벽난로·양말 걸이, 1월 떡국 상·복주머니, 2월 초콜릿 분수·하트 깃발), 날씨 장수
// (우산꽂이·장화·무지개 모빌, 눈사람·썰매·눈꽃), 각인(글자 네온·기념일 달력), 집들이 트로피.
// 선은 다른 물건처럼 바탕색을 어둡게 한 색이다. 켜면(ctx.on, shared/toggles.ts) 불이 붙고, 김이 오르고, 초콜릿이
// 흐르고, 우산이 펼쳐지고, 장식이 흔들리거나 반짝인다.

import type { CSSProperties, ReactNode } from "react";
import { C, legs, shade, type Art, type Build, type WallDraw } from "../kit";
import { halo, sparkles, steam } from "./fx";
import { EDGE } from "../iso";

const ink = (c: string) => shade(c, -0.35);
const FONT = { fontFamily: "var(--font-sans), system-ui, sans-serif", fontWeight: 700 } as const;
const css = (o: Record<string, string>) => o as CSSProperties;
/** 번지는 빛: 누르기를 가로채지 않게(물건을 누르는 자리는 HitBox 가 맡는다) */
const glow = (...args: Parameters<typeof halo>) => <g pointerEvents="none">{halo(...args)}</g>;

/** 면 좌표(위로 z) 안에서 밑동을 기준으로 일렁이게: 면은 위아래가 뒤집혀 있어 한 번 더 뒤집어 fx-flicker 의 기준을 밑으로 맞춘다 */
const flickerUp = (node: ReactNode, delay = 0) => (
  <g transform="scale(1 -1)">
    <g className="fx-flicker" style={{ animationDelay: `${delay}s` }}>
      <g transform="scale(1 -1)">{node}</g>
    </g>
  </g>
);

/** 벽 좌표(1 이 한 칸)에 화면 크기로 만든 반짝임을 줄여 둔다 */
const wallSparkles = (cx: number, cy: number, r: number, color: string) => (
  <g transform={`translate(${cx} ${cy}) scale(0.032)`}>{sparkles(0, 0, r, color)}</g>
);

/** 김: 낮의 밝은 벽 앞에서도 보이게 조금 회색 */
const STEAM = "#D9E0E3";

/** 면 위(위가 +)에 바로 선 글자 */
const faceText = (x: number, y: number, size: number, fill: string, text: string): ReactNode => (
  <text x={x} y={-y} fontSize={size} textAnchor="middle" fill={fill} transform="scale(1,-1)" style={FONT}>
    {text}
  </text>
);

// ── 바닥 물건 ────────────────────────────────────────────────────

const fireplace: Build = (a, { on, id }) => {
  const STONE = "#E6D9C6";
  const MANTEL = "#A06C45";
  a.shadow({ d: 0.75 });
  // 켜면 난로 앞 바닥까지 불빛이 번진다
  if (on) a.dot(1, 0.92, 0, (sx, sy) => glow(`${id}-floor`, sx, sy, 44, "#FFB347", 0.5, 0.5), 0.36, 0);
  a.box({ x: 0.06, y: 0, w: 1.88, d: 0.55, h: 1.18, c: STONE });
  a.box({ x: 0, y: 0, z: 1.18, w: 2, d: 0.68, h: 0.1, c: MANTEL });
  // 아궁이: 끄면 장작만, 켜면 장작 위로 불꽃이 일렁이고 안이 환하다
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
      {on && (
        <>
          <ellipse cx={1} cy={0.3} rx={0.42} ry={0.32} fill="#FFB347" opacity={0.28} />
          {flickerUp(
            <path d="M 0.82 0.15 C 0.8 0.32 0.92 0.36 0.9 0.5 C 1 0.42 1.02 0.3 1 0.2 C 1.08 0.3 1.12 0.4 1.1 0.56 C 1.2 0.44 1.22 0.28 1.16 0.15 Z" fill="#F7913D" />,
          )}
          {flickerUp(<path d="M 0.92 0.15 C 0.92 0.26 0.98 0.3 0.98 0.38 C 1.04 0.32 1.06 0.24 1.06 0.15 Z" fill="#FFE07A" />, -0.45)}
        </>
      )}
    </g>,
  );
  // 아궁이의 불빛과 튀어 오르는 불티: 앞면이 보이는 방향에서만(뒷모습에 새지 않게)
  if (on)
    a.add([0.99, 0.55, 0.3, 1.01, 0.57, 0.31], (v) => {
      if (!v.sees(0, 1)) return null;
      const [sx, sy] = v.p(1, 0.55, 0.3);
      return (
        <g pointerEvents="none">
          {glow(`${id}-fire`, sx, sy, 26, "#FFA347", 0.5)}
          {(
            [
              [-3, 0],
              [2.5, 0.8],
              [0.5, 1.6],
            ] as const
          ).map(([dx, d]) => (
            <circle key={dx} className="fx-rise" style={css({ "--fx-rise": "-9px", "--fx-delay": `${d}s` })} cx={sx + dx} cy={sy - 2} r={0.6} fill="#FFD36A" />
          ))}
        </g>
      );
    });
  a.dot(0.4, 0.3, 1.28, (sx, sy) => (
    <g>
      <rect x={sx - 4} y={sy - 9} width={8} height={9} rx={1.5} fill="#E24B48" stroke={ink("#E24B48")} strokeWidth={EDGE} />
      <rect x={sx - 4} y={sy - 10.5} width={8} height={2.6} rx={1} fill="#fff" />
    </g>
  ));
  a.dot(1.62, 0.3, 1.28, (sx, sy) => (
    <g>
      <circle cx={sx} cy={sy - 5} r={4.2} fill="#3F7D4E" stroke={ink("#3F7D4E")} strokeWidth={EDGE} />
      <circle cx={sx + 1.4} cy={sy - 6} r={1.1} fill="#E24B48" />
    </g>
  ));
};

const newyearTable: Build = (a, { on }) => {
  const LACQUER = "#8C3B30";
  a.shadow();
  legs(a, 0.12, 0.12, 0.8, 0.8, 0.3, shade(LACQUER, -0.2));
  a.box({ x: 0.06, y: 0.06, z: 0.3, w: 0.88, d: 0.88, h: 0.07, c: LACQUER });
  // 떡국 두 그릇. 켜면 갓 끓인 듯 김이 몽글몽글 오르고, 김치 접시와 둘째 수저가 놓인다.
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
        <path d={`M ${sx - 1} ${sy - 1.6} l 0.6 -0.4 l 0.7 0.5`} stroke="#3F7D4E" strokeWidth={EDGE} fill="none" />
        {on ? (
          steam(sx, sy - 2.5, 3, STEAM, 3.4)
        ) : (
          <path d={`M ${sx - 2} ${sy - 4} q 1.6 -2 0 -4 q -1.6 -2 0 -4 M ${sx + 2} ${sy - 4} q 1.6 -2 0 -4 q -1.6 -2 0 -4`} fill="none" stroke="#fff" strokeWidth={0.8} opacity={0.7} strokeLinecap="round" />
        )}
      </g>
    ));
  }
  a.line([0.18, 0.75, 0.38], [0.42, 0.78, 0.38], "#C7A15A", 1.2);
  if (!on) return;
  a.line([0.56, 0.86, 0.38], [0.8, 0.88, 0.38], "#C7A15A", 1.2);
  a.cyl({ cx: 0.76, cy: 0.24, z: 0.37, r: 0.1, h: 0.025, c: "#F3EEE6", top: "#FFFDF7" });
  a.dot(
    0.76,
    0.24,
    0.395,
    (sx, sy) => (
      <g>
        <ellipse cx={sx} cy={sy - 0.6} rx={3.2} ry={1.6} fill="#D9553A" />
        <path d={`M ${sx - 2.4} ${sy - 0.8} q 1.2 -1.4 2.4 -0.4 q 1.2 -1.4 2.4 0`} stroke="#F2A15A" strokeWidth={EDGE} fill="none" />
      </g>
    ),
    0.1,
    0.03,
  );
};

const chocoFountain: Build = (a, { on }) => {
  const CHOCO = "#6B3F2A";
  a.shadow({ x: 0.14, y: 0.14, w: 0.72, d: 0.72 });
  a.cyl({ cx: 0.5, cy: 0.5, r: 0.34, h: 0.05, c: "#D9D4CC", top: "#EEEAE3" });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.05, r: 0.24, h: 0.14, c: CHOCO, top: shade(CHOCO, 0.1) });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.19, r: 0.04, h: 0.36, c: "#C9C2B8" });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.45, r: 0.17, h: 0.06, c: CHOCO, top: shade(CHOCO, 0.12) });
  a.cyl({ cx: 0.5, cy: 0.5, z: 0.7, r: 0.1, h: 0.05, c: CHOCO, top: shade(CHOCO, 0.14) });
  // 켜면 위 접시에서 가운데 접시로, 가운데 접시에서 아래 그릇으로 초콜릿이 막처럼 흘러내린다(기둥과 접시 옆을 덮는다).
  if (on)
    for (const [z0, r0, z1, r1] of [
      [0.75, 0.1, 0.51, 0.13],
      [0.51, 0.17, 0.19, 0.215],
    ])
      a.add([0.5 - r1, 0.5 - r1, z1, 0.5 + r1, 0.5 + r1, z0], (v) => {
        const [cx, y0] = v.p(0.5, 0.5, z0);
        const [, y1] = v.p(0.5, 0.5, z1);
        const [R0, R1] = [r0 * 39.6, r1 * 39.6];
        return (
          <g pointerEvents="none">
            <path d={`M ${cx - R0} ${y0} A ${R0} ${R0 / 2} 0 0 0 ${cx + R0} ${y0} L ${cx + R1} ${y1} A ${R1} ${R1 / 2} 0 0 1 ${cx - R1} ${y1} Z`} fill={CHOCO} opacity={0.94} />
            {[-0.6, -0.15, 0.3, 0.7].map((f, i) => (
              <line
                key={f}
                className="fx-pulse"
                style={{ animationDelay: `${-i * 0.55}s` }}
                x1={cx + f * R0}
                y1={y0 + (R0 / 2) * Math.sqrt(1 - f * f) - 0.4}
                x2={cx + f * R1}
                y2={y1 + (R1 / 2) * Math.sqrt(1 - f * f) - 1}
                stroke={shade(CHOCO, 0.3)}
                strokeWidth={0.7}
                strokeLinecap="round"
              />
            ))}
          </g>
        );
      });
  a.dot(0.5, 0.5, 0.75, (sx, sy) => (
    <g>
      {!on && <path d={`M ${sx - 2} ${sy} q -1 6 0 10 M ${sx + 2} ${sy} q 1 6 0 10`} stroke={CHOCO} strokeWidth={1.4} fill="none" />}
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

/** 펼친 우산(화면 좌표): (x, y) 는 꽂이 안에 들어간 자루 끝, 자루가 위로 h 만큼 올라가 반지름 R 의 갓을 편다 */
function openUmbrella(x: number, y: number, h: number, R: number, c: string) {
  const top = y - h;
  const ry = R / 2;
  const dome = top - R * 0.62;
  const n = 6;
  // 갓의 앞쪽 테두리 점들(화면 아래쪽 반): 오른쪽 끝에서 왼쪽 끝으로
  const rim = Array.from({ length: n + 1 }, (_, i) => [x + R * Math.cos((Math.PI * i) / n), top + ry * Math.sin((Math.PI * i) / n)] as const);
  const apex = [x, top - R * 0.47] as const;
  let edge = `M ${x + R} ${top} C ${x + R} ${dome} ${x - R} ${dome} ${x - R} ${top}`;
  for (let i = n - 1; i >= 0; i--) edge += ` Q ${(rim[i][0] + rim[i + 1][0]) / 2} ${(rim[i][1] + rim[i + 1][1]) / 2 + 1.8} ${rim[i][0]} ${rim[i][1]}`;
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={top} stroke="#6B4A36" strokeWidth={1.1} />
      <path d={`${edge} Z`} fill={c} stroke={ink(c)} strokeWidth={EDGE} strokeLinejoin="round" />
      {[0, 2, 4].map((i) => (
        <path key={i} d={`M ${apex[0]} ${apex[1]} L ${rim[i][0]} ${rim[i][1]} L ${rim[i + 1][0]} ${rim[i + 1][1]} Z`} fill={shade(c, 0.35)} />
      ))}
      {rim.slice(1, n).map(([px, py], i) => (
        <line key={i} x1={apex[0]} y1={apex[1]} x2={px} y2={py} stroke={ink(c)} strokeWidth={0.45} />
      ))}
      <line x1={apex[0]} y1={apex[1]} x2={apex[0]} y2={apex[1] - 2.2} stroke="#6B4A36" strokeWidth={1} strokeLinecap="round" />
    </g>
  );
}

const umbrellaStand: Build = (a, { on }) => {
  const BUCKET = "#4E7FB5";
  const PINK = "#F3A6B8";
  a.shadow({ x: 0.26, y: 0.26, w: 0.48, d: 0.48 });
  a.cyl({ cx: 0.5, cy: 0.5, r: 0.17, h: 0.46, c: BUCKET, top: "#2F4F72", taper: -0.02 });
  // 켜면 분홍 우산을 펼쳐 꽂아 말린다(노랑은 접힌 채)
  for (const [dx, c, h] of (
    [
      [-0.06, "#F7D24A", 0.92],
      [0.07, PINK, 0.82],
    ] as [number, string, number][]
  ).slice(0, on ? 1 : 2))
    a.dot(0.5 + dx, 0.5 - dx, 0.42, (sx, sy) => {
      const top = sy - (h - 0.42) * 28;
      return (
        <g>
          <path d={`M ${sx} ${sy + 2} L ${sx - 3.4} ${top + 9} L ${sx} ${top} L ${sx + 3.4} ${top + 9} Z`} fill={c} stroke={ink(c)} strokeWidth={EDGE} strokeLinejoin="round" />
          <path d={`M ${sx} ${top} l 0 -3 q 0 -3 3 -3`} stroke="#6B4A36" strokeWidth={1.1} fill="none" strokeLinecap="round" />
        </g>
      );
    }, 0.08, h - 0.42);
  if (on)
    a.dot(
      0.57,
      0.43,
      0.42,
      (sx, sy) => (
        <g>
          <g transform={`rotate(16 ${sx} ${sy})`}>{openUmbrella(sx, sy + 2, 20, 13, PINK)}</g>
          {/* 기운 갓의 양 끝에서 떨어지는 빗방울 */}
          {(
            [
              [17, -11, 0],
              [-7.5, -18, 1.1],
            ] as const
          ).map(([dx, dy, d]) => (
            <path
              key={dx}
              className="fx-rise"
              style={css({ "--fx-rise": "9px", "--fx-delay": `${d}s` })}
              d={`M ${sx + dx} ${sy + dy} q 0.9 1.4 0 2.2 q -0.9 -0.8 0 -2.2 Z`}
              fill="#8EC3E6"
            />
          ))}
        </g>
      ),
      0.3,
      0.75,
    );
};

const rainBoots: Build = (a, { on }) => {
  const BOOT = "#F2C230";
  a.shadow({ x: 0.2, y: 0.25, w: 0.6, d: 0.5 });
  // 켜면 장화 옆에 물웅덩이가 고여 물결이 퍼지고(바닥이라 장화보다 먼저), 장화는 젖어 반짝이며 물방울이 떨어진다
  if (on)
    a.dot(
      0.6,
      0.78,
      0,
      (sx, sy) => (
        <g pointerEvents="none">
          <ellipse cx={sx} cy={sy} rx={13} ry={5.6} fill="rgba(126,184,222,.55)" stroke="rgba(92,150,196,.6)" strokeWidth={0.5} />
          <ellipse cx={sx - 4} cy={sy - 1.6} rx={4} ry={1.2} fill="rgba(255,255,255,.5)" />
          {[0, 1].map((i) => (
            <ellipse key={i} className="fx-pulse" style={{ animationDelay: `${-i * 1.1}s` }} cx={sx + 3} cy={sy + 0.6} rx={2.4 + i * 3} ry={1.1 + i * 1.4} fill="none" stroke="#FFFFFF" strokeWidth={EDGE} />
          ))}
        </g>
      ),
      0.2,
      0,
    );
  for (const [x, y] of [
    [0.36, 0.42],
    [0.6, 0.58],
  ])
    a.dot(x, y, 0, (sx, sy) => (
      <g>
        <path d={`M ${sx - 3} ${sy - 13} L ${sx + 2} ${sy - 13} L ${sx + 2} ${sy - 3} Q ${sx + 7} ${sy - 3} ${sx + 7} ${sy} L ${sx - 3} ${sy} Z`} fill={BOOT} stroke={ink(BOOT)} strokeWidth={0.7} strokeLinejoin="round" />
        <rect x={sx - 3.4} y={sy - 14} width={5.8} height={2} rx={0.8} fill={shade(BOOT, -0.1)} stroke={ink(BOOT)} strokeWidth={0.5} />
        <path d={`M ${sx - 3} ${sy - 0.6} L ${sx + 7} ${sy - 0.6}`} stroke="#5C4636" strokeWidth={1.2} />
        {on && (
          <>
            <path d={`M ${sx - 1.6} ${sy - 10.5} l 0 5`} stroke="rgba(255,255,255,.75)" strokeWidth={0.9} strokeLinecap="round" />
            <path
              className="fx-rise"
              style={css({ "--fx-rise": "6px", "--fx-delay": `${x * 2}s` })}
              d={`M ${sx + 6.4} ${sy - 2.6} q 0.9 1.4 0 2.2 q -0.9 -0.8 0 -2.2 Z`}
              fill="#8EC3E6"
            />
          </>
        )}
      </g>
    ), 0.12, 0.4);
};

const snowman: Build = (a, { on }) => {
  const SNOW = "#FAFCFF";
  a.shadow({ x: 0.16, y: 0.16, w: 0.68, d: 0.68 });
  const ball = (z: number, r: number) =>
    a.dot(0.5, 0.5, z, (sx, sy) => <circle cx={sx} cy={sy - r} r={r} fill={SNOW} stroke="#BFD0DE" strokeWidth={0.8} />, r / 28, (r * 2) / 28);
  ball(0, 11.5);
  ball(0.62, 8.5);
  // 켜면 나뭇가지 팔이 나와 한 손을 흔든다(투명한 점은 흔드는 기준을 어깨에 맞춘다)
  if (on)
    a.dot(
      0.5,
      0.5,
      0.62,
      (sx, sy) => (
        <g stroke="#7A5A44" strokeWidth={1.1} strokeLinecap="round" fill="none">
          <path d={`M ${sx - 7.4} ${sy - 11} L ${sx - 14} ${sy - 14.4} M ${sx - 11.6} ${sy - 13.2} l -0.8 -2.4 M ${sx - 14} ${sy - 14.4} l -1.8 0.4`} />
          <g className="fx-sway">
            <circle cx={sx - 0.4} cy={sy - 11} r={0.01} stroke="none" />
            <path d={`M ${sx + 7.4} ${sy - 11} L ${sx + 13.2} ${sy - 18.4} M ${sx + 11} ${sy - 15.6} l 2.4 -0.4 M ${sx + 13.2} ${sy - 18.4} l -0.2 -2.2 M ${sx + 13.2} ${sy - 18.4} l 2 -0.8`} />
          </g>
        </g>
      ),
      0.3,
      0.5,
    );
  a.dot(0.5, 0.5, 1.12, (sx, sy) => (
    <g>
      <circle cx={sx} cy={sy - 6} r={6.4} fill={SNOW} stroke="#BFD0DE" strokeWidth={0.8} />
      <circle cx={sx - 2} cy={sy - 7} r={0.8} fill="#2E3438" />
      <circle cx={sx + 2.2} cy={sy - 7} r={0.8} fill="#2E3438" />
      {on && (
        <>
          <ellipse cx={sx - 3.6} cy={sy - 4.8} rx={1.3} ry={0.8} fill="#F7A8B8" opacity={0.85} />
          <ellipse cx={sx + 3.9} cy={sy - 4.8} rx={1.3} ry={0.8} fill="#F7A8B8" opacity={0.85} />
        </>
      )}
      <path d={`M ${sx} ${sy - 5.4} l 5 1 l -5 1 Z`} fill="#F28C38" />
      <rect x={sx - 6} y={sy - 0.6} width={12} height={2.4} rx={1} fill="#E24B48" />
      <rect x={sx + 2} y={sy + 1} width={2.4} height={5} rx={1} fill="#E24B48" />
      <rect x={sx - 4.4} y={sy - 16} width={8.8} height={5.6} rx={0.8} fill="#2E3438" />
      <rect x={sx - 6.4} y={sy - 11} width={12.8} height={1.6} rx={0.8} fill="#2E3438" />
    </g>
  ), 0.24, 0.3);
  // 둘레에 눈 결정이 반짝인다
  if (on) a.dot(0.5, 0.5, 0.95, (sx, sy) => sparkles(sx, sy - 6, 15, "#8DC6EC"), 0.3, 0.5);
};

/** 리본을 두른 선물 상자: 네 옆면의 세로 리본, 윗면의 열십자, 위의 나비 매듭 */
function gift(a: Art, x: number, y: number, z: number, w: number, d: number, h: number, c: string, ribbon: string) {
  const [mx, my, top] = [x + w / 2, y + d / 2, z + h];
  const band = (u: number) => <rect x={u - 0.025} y={z} width={0.05} height={h} fill={ribbon} />;
  a.box({ x, y, z, w, d, h, c });
  a.face("y", y + d, { u: [mx - 0.03, mx + 0.03], z: [z, top] }, band(mx));
  a.face("y", y, { u: [mx - 0.03, mx + 0.03], z: [z, top], out: -1 }, band(mx));
  a.face("x", x + w, { u: [my - 0.03, my + 0.03], z: [z, top] }, band(my));
  a.face("x", x, { u: [my - 0.03, my + 0.03], z: [z, top], out: -1 }, band(my));
  a.add([x, y, top, x + w, y + d, top], (v) => (
    <path d={`M ${v.p(mx, y, top)} L ${v.p(mx, y + d, top)} M ${v.p(x, my, top)} L ${v.p(x + w, my, top)}`} stroke={ribbon} strokeWidth={1.4} />
  ));
  a.dot(
    mx,
    my,
    top,
    (sx, sy) => (
      <g fill={ribbon} stroke={ink(ribbon)} strokeWidth={0.4}>
        <ellipse cx={sx - 2} cy={sy - 1.2} rx={2} ry={1.3} transform={`rotate(-20 ${sx - 2} ${sy - 1.2})`} />
        <ellipse cx={sx + 2} cy={sy - 1.2} rx={2} ry={1.3} transform={`rotate(20 ${sx + 2} ${sy - 1.2})`} />
        <circle cx={sx} cy={sy - 0.8} r={0.9} />
      </g>
    ),
    0.05,
    0.05,
  );
}

const sled: Build = (a, { on }) => {
  const WOOD = "#C98B54";
  a.shadow({ x: 0.1, y: 0.15, w: 0.8, d: 0.7 });
  a.line([0.2, 0.15, 0.06], [0.2, 0.85, 0.06], "#B84A3A", 2.2);
  a.line([0.8, 0.15, 0.06], [0.8, 0.85, 0.06], "#B84A3A", 2.2);
  a.dot(0.2, 0.12, 0.06, (sx, sy) => <path d={`M ${sx} ${sy} q -4 -2 -2 -6`} stroke="#B84A3A" strokeWidth={2.2} fill="none" strokeLinecap="round" />);
  a.dot(0.8, 0.12, 0.06, (sx, sy) => <path d={`M ${sx} ${sy} q -4 -2 -2 -6`} stroke="#B84A3A" strokeWidth={2.2} fill="none" strokeLinecap="round" />);
  for (const y of [0.22, 0.42, 0.62]) a.box({ x: 0.14, y, z: 0.16, w: 0.72, d: 0.14, h: 0.05, c: WOOD });
  a.line([0.5, 0.1, 0.24], [0.5, -0.05, 0.4], "#7A5A44", 1);
  // 켜면 썰매 위에 선물 상자 둘이 실려 있다
  if (on) {
    gift(a, 0.2, 0.28, 0.21, 0.3, 0.3, 0.26, "#E24B48", "#F2C230");
    gift(a, 0.54, 0.44, 0.21, 0.24, 0.24, 0.18, "#3F7D4E", "#F3F0E8");
  }
};

const trophy: Build = (a, { engrave, on, id }) => {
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
  // 켜면 잔에 빛줄기가 번쩍이고(잔과 겹친 상자라 잔 다음에 그려진다), 별이 빛나며 둘레에 반짝임이 인다
  if (on)
    a.dot(
      0.5,
      0.5,
      0.42,
      (sx, sy) => (
        <path className="fx-blink" d={`M ${sx - 3.6} ${sy - 3} L ${sx - 1.6} ${sy - 3} L ${sx - 2.8} ${sy - 9.4} L ${sx - 4.4} ${sy - 9.4} Z`} fill="rgba(255,255,255,.75)" />
      ),
      0.12,
      0.36,
    );
  a.dot(0.5, 0.5, 0.8, (sx, sy) => (
    <>
      {on && glow(`${id}-star`, sx, sy - 4, 11, "#FFE9A0", 0.7)}
      <path d={`M ${sx} ${sy - 7} l 1.2 2.6 l 2.8 0.2 l -2.2 1.8 l 0.8 2.8 l -2.6 -1.6 l -2.6 1.6 l 0.8 -2.8 l -2.2 -1.8 l 2.8 -0.2 Z`} fill="#FFF1B8" stroke={ink(GOLD)} strokeWidth={0.4} />
    </>
  ));
  if (on) a.dot(0.5, 0.5, 0.86, (sx, sy) => sparkles(sx, sy - 8, 13, "#F2B830"), 0.3, 0.4);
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
  wall_stocking: (u, { on }) => {
    // 켜면 양말 입구에서 선물 상자와 지팡이 사탕이 빼꼼 오르내린다(입구 테두리 뒤에 그려 아랫부분이 양말 속에 든다)
    const peek = (node: ReactNode, delay: number) => (
      <g className="fx-bob" style={css({ "--fx-bob": "-0.06px", animationDelay: `${delay}s` })}>
        {node}
      </g>
    );
    const sock = (x: number, c: string, inside?: ReactNode) => (
      <g>
        {inside}
        <path d={`M ${x} 0.8 L ${x} 1.28 Q ${x} 1.42 ${x + 0.14} 1.42 L ${x + 0.26} 1.42 Q ${x + 0.32} 1.36 ${x + 0.26} 1.3 L ${x + 0.18} 1.24 L ${x + 0.18} 0.8 Z`} fill={c} stroke={ink(c)} strokeWidth={0.012} strokeLinejoin="round" />
        <rect x={x - 0.02} y={0.74} width={0.22} height={0.1} rx={0.03} fill="#FFFFFF" stroke="#D8D8D8" strokeWidth={0.008} />
      </g>
    );
    const box = (x: number) =>
      peek(
        <g transform={`rotate(-10 ${x + 0.09} 0.68)`}>
          <rect x={x + 0.01} y={0.58} width={0.16} height={0.2} rx={0.012} fill="#F2C230" stroke={ink("#F2C230")} strokeWidth={0.008} />
          <rect x={x + 0.075} y={0.58} width={0.03} height={0.2} fill="#D9443C" />
          <path d={`M ${x + 0.09} 0.58 q -0.06 -0.07 -0.08 -0.01 q 0.03 0.03 0.08 0.01 q 0.06 -0.07 0.08 -0.01 q -0.03 0.03 -0.08 0.01`} fill="#D9443C" />
        </g>,
        0,
      );
    const cane = (x: number) =>
      peek(
        <g fill="none" strokeLinecap="round">
          <path d={`M ${x + 0.06} 0.8 L ${x + 0.06} 0.6 Q ${x + 0.06} 0.52 ${x + 0.12} 0.52 Q ${x + 0.18} 0.52 ${x + 0.18} 0.58`} stroke="#FFFFFF" strokeWidth={0.04} />
          <path d={`M ${x + 0.06} 0.8 L ${x + 0.06} 0.6 Q ${x + 0.06} 0.52 ${x + 0.12} 0.52 Q ${x + 0.18} 0.52 ${x + 0.18} 0.58`} stroke="#E5484D" strokeWidth={0.04} strokeDasharray="0.03 0.03" />
        </g>,
        -0.6,
      );
    return (
      <g>
        <path d={`M ${u + 0.08} 0.66 Q ${u + 0.5} 0.74 ${u + 0.92} 0.66`} fill="none" stroke="#7A5A44" strokeWidth={0.014} />
        {sock(u + 0.22, "#D9443C", on ? box(u + 0.22) : undefined)}
        {sock(u + 0.6, "#3F7D4E", on ? cane(u + 0.6) : undefined)}
      </g>
    );
  },

  wall_lucky: (u, { on }) => {
    const RED = "#C9353A";
    const cx = u + 0.5;
    const pouch = (
      <>
        <line x1={cx} y1={0.5} x2={cx} y2={0.82} stroke="#7A5A44" strokeWidth={0.012} />
        <path d={`M ${cx - 0.12} 0.86 Q ${cx} 0.8 ${cx + 0.12} 0.86 Q ${cx + 0.34} 1.06 ${cx + 0.3} 1.34 Q ${cx} 1.5 ${cx - 0.3} 1.34 Q ${cx - 0.34} 1.06 ${cx - 0.12} 0.86 Z`} fill={RED} stroke={ink(RED)} strokeWidth={0.012} />
        <path d={`M ${cx - 0.14} 0.88 Q ${cx} 0.96 ${cx + 0.14} 0.88`} fill="none" stroke="#F2C230" strokeWidth={0.02} />
        <circle cx={cx} cy={1.17} r={0.1} fill="none" stroke="#F2C230" strokeWidth={0.018} />
        <circle cx={cx} cy={1.17} r={0.04} fill="#F2C230" />
        <path d={`M ${cx - 0.05} 0.92 l -0.04 0.26 M ${cx + 0.05} 0.92 l 0.04 0.26`} stroke="#F2C230" strokeWidth={0.012} />
      </>
    );
    if (!on) return <g>{pouch}</g>;
    // 켜면 주머니가 못에 매달린 채 흔들리고, 밑에 달린 술이 한 박자 늦게 따라 흔들리며 금빛이 반짝인다
    return (
      <g>
        <g className="fx-swing">
          {pouch}
          <g className="fx-swing" style={{ animationDelay: "-0.9s" }}>
            <circle cx={cx} cy={1.465} r={0.03} fill="#F2C230" />
            <rect x={cx - 0.035} y={1.49} width={0.07} height={0.04} rx={0.01} fill="#F2C230" />
            <path d={`M ${cx - 0.035} 1.53 L ${cx - 0.07} 1.76 L ${cx + 0.07} 1.76 L ${cx + 0.035} 1.53 Z`} fill={RED} />
            <path d={`M ${cx - 0.03} 1.56 l -0.02 0.18 M ${cx} 1.56 l 0 0.19 M ${cx + 0.03} 1.56 l 0.02 0.18`} stroke={ink(RED)} strokeWidth={0.008} />
          </g>
        </g>
        {wallSparkles(cx, 1.08, 15, "#F2C230")}
      </g>
    );
  },

  wall_heart_banner: (u, { on }) => {
    const y0 = 0.6;
    const hearts = Array.from({ length: 7 }, (_, i) => u + 0.18 + i * 0.27);
    // 켜면 하트가 저마다 한들한들 흔들리고, 작은 하트가 위로 둥실 떠오른다
    return (
      <g>
        <path d={`M ${u + 0.06} ${y0} Q ${u + 1} ${y0 + 0.24} ${u + 1.94} ${y0}`} fill="none" stroke="#9E6B4F" strokeWidth={0.012} />
        {hearts.map((x, i) => {
          const t = (x - u - 0.06) / 1.88;
          const y = y0 + 0.48 * t * (1 - t) + 0.12;
          const c = i % 2 ? "#F58BA6" : "#E5486E";
          const heart = <path key={i} d={heartD(x, y, 0.08)} fill={c} stroke={ink(c)} strokeWidth={0.008} />;
          return on ? (
            <g key={i} className="fx-swing" style={{ animationDelay: `${-i * 0.4}s` }}>
              {heart}
            </g>
          ) : (
            heart
          );
        })}
        {on &&
          [0.5, 1.1, 1.6].map((x, i) => (
            <path key={x} className="fx-rise" style={css({ "--fx-rise": "-0.5px", "--fx-delay": `${i * 0.8}s` })} d={heartD(u + x, 0.55, 0.05)} fill={i % 2 ? "#F58BA6" : "#E5486E"} />
          ))}
      </g>
    );
  },

  wall_rainbow: (u, { on }) => {
    const cx = u + 0.5;
    const colors = ["#E5484D", "#F28C38", "#F2C230", "#5DB37E", "#4E7FB5", "#7A6BC4"];
    const mobile = (
      <>
        <line x1={cx} y1={0.45} x2={cx} y2={0.7} stroke="#7A5A44" strokeWidth={0.01} />
        {colors.map((c, i) => (
          <path key={c} d={`M ${cx - 0.4 + i * 0.045} 1.25 A ${0.4 - i * 0.045} ${0.4 - i * 0.045} 0 0 1 ${cx + 0.4 - i * 0.045} 1.25`} stroke={c} strokeWidth={0.045} strokeLinecap="round" />
        ))}
        <ellipse cx={cx - 0.36} cy={1.27} rx={0.12} ry={0.07} fill="#FFFFFF" stroke="#C9D6E0" strokeWidth={0.008} />
        <ellipse cx={cx + 0.36} cy={1.27} rx={0.12} ry={0.07} fill="#FFFFFF" stroke="#C9D6E0" strokeWidth={0.008} />
      </>
    );
    if (!on)
      return (
        <g fill="none">
          {mobile}
          {[0.12, 0.24].map((d) => (
            <path key={d} d={`M ${cx - 0.2 + d} 1.36 l 0 0.08`} stroke="#7FB8E6" strokeWidth={0.014} strokeLinecap="round" />
          ))}
        </g>
      );
    // 켜면 모빌이 줄에 매달려 흔들리고, 구름에서 빗방울이 떨어지며 무지개 둘레가 반짝인다
    return (
      <g fill="none">
        <g className="fx-swing">{mobile}</g>
        {[-0.38, -0.3, 0.32, 0.4].map((d, i) => (
          <path
            key={d}
            className="fx-rise"
            style={css({ "--fx-rise": "0.3px", "--fx-delay": `${i * 0.6}s` })}
            d={`M ${cx + d} 1.36 l 0 0.08`}
            stroke="#7FB8E6"
            strokeWidth={0.016}
            strokeLinecap="round"
          />
        ))}
        {wallSparkles(cx, 0.98, 14, "#F2C230")}
      </g>
    );
  },

  wall_snowflake: (u, { on, id }) => {
    const [cx, cy, r] = [u + 0.5, 1.05, 0.34];
    const arms = Array.from({ length: 6 }, (_, i) => (i * Math.PI) / 3);
    const flake = (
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
    if (!on) return flake;
    // 켜면 눈꽃이 천천히 돌며(모양이 가운데로 고르니 도는 기준도 가운데) 옅게 빛나고 둘레가 반짝인다
    return (
      <g>
        {glow(`${id}-flake`, cx, cy, 0.55, "#CBEBFF", 0.7)}
        <g className="fx-spin-slow">{flake}</g>
        {wallSparkles(cx, cy, 13, "#7FBDE6")}
      </g>
    );
  },

  wall_neon_text: (u, { on, engrave }) => {
    const text = (engrave?.text ?? "우리 둘").slice(0, 8);
    const size = text.length > 5 ? 0.24 : 0.3;
    // 끄면 흐린 유리관, 켜면 분홍 네온이 켜지고 둘레 빛이 은은히 숨 쉰다
    return (
      <g>
        <rect x={u + 0.1} y={0.72} width={1.8} height={0.66} rx={0.06} fill="rgba(255,255,255,.22)" stroke="rgba(120,120,130,.3)" strokeWidth={0.012} />
        <path d={`M ${u + 1} 1.38 C ${u + 1.02} 1.6 ${u + 1.3} 1.56 ${u + 1.32} 1.8 L ${u + 1.32} 2.18`} fill="none" stroke={C.slate} strokeWidth={0.014} />
        {on && (
          <g opacity={0.32}>
            <text className="fx-pulse" x={u + 1} y={1.16} fontSize={size} textAnchor="middle" fill="none" stroke="#FF5C9D" strokeWidth={0.12} style={FONT}>
              {text}
            </text>
          </g>
        )}
        <text x={u + 1} y={1.16} fontSize={size} textAnchor="middle" fill="none" stroke={on ? "#FF7AB6" : "#CDBAC4"} strokeWidth={0.05} style={FONT}>
          {text}
        </text>
        <text x={u + 1} y={1.16} fontSize={size} textAnchor="middle" fill="none" stroke={on ? "#FFF0F6" : "#ECE4E8"} strokeWidth={0.016} style={FONT}>
          {text}
        </text>
      </g>
    );
  },

  wall_calendar_date: (u, { now, engrave, on }) => {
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
        {/* 날짜 둘레: 끄면 동그라미, 켜면 두근거리는 하트 */}
        {on ? (
          <path className="fx-pulse" d={heartD(x0 + w / 2, top + 0.5, 0.24)} fill="rgba(229,72,110,.14)" stroke="#E5486E" strokeWidth={0.022} />
        ) : (
          <circle cx={x0 + w / 2} cy={top + 0.52} r={0.21} fill="none" stroke="#E5486E" strokeWidth={0.02} />
        )}
        <text x={x0 + w / 2} y={top + 0.6} fontSize={0.24} textAnchor="middle" fill="#2E3438" style={FONT}>
          {d}
        </text>
        <text x={x0 + w / 2} y={top + 0.9} fontSize={0.075} textAnchor="middle" fill="#6B6460" style={FONT}>
          {label}
        </text>
        <rect x={x0 - 0.01} y={top - 0.03} width={w + 0.02} height={0.06} rx={0.015} fill={C.slate} />
        {/* 켜면 작은 하트가 달력 위로 떠오르고 둘레가 반짝인다 */}
        {on &&
          (
            [
              [0.04, -0.1],
              [0.56, -0.18],
            ] as const
          ).map(([x, y], i) => (
            <path key={x} className="fx-rise" style={css({ "--fx-rise": "-0.4px", "--fx-delay": `${i * 1.1}s` })} d={heartD(x0 + x, top + y, 0.045)} fill="#E5486E" />
          ))}
        {on && wallSparkles(x0 + w / 2, top + 0.5, 15, "#F2B830")}
      </g>
    );
  },
};
