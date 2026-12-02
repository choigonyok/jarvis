// 씻는 물건의 그림: 욕조. 등은 y = 0(벽) 쪽, 앞은 +y 쪽(왼쪽 아래)이다.
// 욕조 위에는 캐릭터가 꼬질꼬질하면 씻기기 아이콘이 뜬다(src/room/Room.tsx 의 돌봄 아이콘).
// 욕조를 누르면 켜고 끈다(shared/toggles.ts): 켜면 꼭지에서 물이 흘러 물결이 일고, 김이 오르고, 오리가 떠서 흔들린다.

import { C, type Build, type P3 } from "../kit";
import { steam } from "./fx";
import { EDGE } from "../iso";

const PORCELAIN = "#F4F6F5";
const RIM = "#FFFFFF";
const WATER = "#A8D8EA";
const WATER_LINE = "#86BFD3";
const BRASS = "#C9A15E";

/** 다리 넷 달린 하얀 욕조: 물이 찰랑이고, 한쪽에 거품과 고무 오리, 반대쪽 끝에 놋쇠 수도꼭지 */
const bathtub: Build = (a, { on }) => {
  a.shadow({ inset: 0.04 });
  for (const [x, y] of [
    [0.24, 0.26],
    [1.76, 0.26],
    [0.24, 0.76],
    [1.76, 0.76],
  ])
    a.cyl({ cx: x, cy: y, r: 0.05, h: 0.13, c: BRASS, taper: 0.015 });
  a.box({ x: 0.1, y: 0.14, z: 0.11, w: 1.8, d: 0.74, h: 0.52, c: PORCELAIN, top: RIM });
  // 물: 윗면 테두리 안쪽을 조금 낮춰 그려 깊어 보이게, 물 위에 빛 한 줄
  const z = 0.63;
  const inner: P3[] = [
    [0.22, 0.24, z - 0.03],
    [1.78, 0.24, z - 0.03],
    [1.78, 0.78, z - 0.03],
    [0.22, 0.78, z - 0.03],
  ];
  a.add([0.1, 0.14, z, 1.9, 0.88, z], (v) => {
    const [hx, hy] = v.p(0.9, 0.42, z - 0.03);
    return (
      <>
        <polygon points={v.pts(inner)} fill={WATER} stroke={WATER_LINE} strokeWidth={0.8} />
        <ellipse cx={hx} cy={hy} rx={7} ry={1.4} fill="#FFFFFF" opacity={0.55} />
      </>
    );
  });
  // 거품: 수도꼭지 반대쪽 끝에 몽글몽글
  for (const [x, y, r] of [
    [1.52, 0.4, 2.6],
    [1.62, 0.56, 3.2],
    [1.46, 0.66, 2.3],
    [1.68, 0.36, 1.8],
  ] as const)
    a.dot(x, y, z - 0.02, (sx, sy) => <circle cx={sx} cy={sy - r * 0.4} r={r} fill="#FFFFFF" stroke="#D6E6EC" strokeWidth={EDGE} />, 0.06, 0.06);
  // 고무 오리
  a.dot(1.1, 0.52, z - 0.02, (sx, sy) => (
    <g className={on ? "fx-bob" : undefined}>
      <ellipse cx={sx} cy={sy - 1.6} rx={3.4} ry={2.2} fill={C.straw} stroke="#C99A2E" strokeWidth={0.5} />
      <circle cx={sx + 2.2} cy={sy - 4.2} r={1.9} fill={C.straw} stroke="#C99A2E" strokeWidth={0.5} />
      <path d={`M ${sx + 3.8} ${sy - 4.3} l 1.6 0.5 l -1.6 0.5 z`} fill="#E8823A" />
      <circle cx={sx + 2.6} cy={sy - 4.7} r={0.35} fill={C.ink} />
    </g>
  ), 0.08, 0.1);
  // 수도꼭지
  a.cyl({ cx: 0.2, cy: 0.51, z, r: 0.035, h: 0.18, c: BRASS });
  a.add([0.18, 0.49, z + 0.1, 0.36, 0.53, z + 0.24], (v) => {
    const d = `M ${v.p(0.2, 0.51, z + 0.16)} C ${v.p(0.2, 0.51, z + 0.26)} ${v.p(0.34, 0.51, z + 0.26)} ${v.p(0.35, 0.51, z + 0.12)}`;
    return (
      <>
        <path d={d} fill="none" stroke="#9C7A3E" strokeWidth={3.2} strokeLinecap="round" />
        <path d={d} fill="none" stroke="#E2C389" strokeWidth={1.8} strokeLinecap="round" />
      </>
    );
  });
  if (!on) return;
  // 켜면: 꼭지 끝에서 물줄기가 떨어져 물결이 퍼지고, 물 위로 김이 오른다
  a.add([0.3, 0.46, z - 0.03, 0.42, 0.56, z + 0.13], (v) => {
    const [x0, y0] = v.p(0.355, 0.51, z + 0.11);
    const [x1, y1] = v.p(0.37, 0.51, z - 0.03);
    return (
      <g pointerEvents="none">
        <path className="fx-flicker" d={`M ${x0} ${y0} Q ${x0 + 0.8} ${(y0 + y1) / 2} ${x1} ${y1}`} fill="none" stroke="#D3F0FA" strokeWidth={1.7} strokeLinecap="round" />
        <ellipse className="fx-pulse" cx={x1} cy={y1} rx={4} ry={1.3} fill="none" stroke="#FFFFFF" strokeWidth={0.7} />
        <ellipse className="fx-pulse" style={{ animationDelay: "1.1s" }} cx={x1} cy={y1} rx={7.5} ry={2.4} fill="none" stroke="#FFFFFF" strokeWidth={0.5} />
      </g>
    );
  });
  a.dot(0.95, 0.5, z + 0.04, (sx, sy) => steam(sx, sy, 3, "rgba(255,255,255,.85)", 7), 0.3, 0.4);
};

export const BUILDS: Record<string, Build> = { bathtub };
