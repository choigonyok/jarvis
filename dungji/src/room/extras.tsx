// 방 바닥에 물건 밖의 것: 포장 선물 상자(받은 사람이 눌러 푼다), 비·눈 오는 날 찾아온 장수의 수레.
// 물건과 같은 규칙: 바탕색, 선은 바탕색을 35% 어둡게.

import { useEffect, useState } from "react";
import { proj } from "../../shared/iso";
import { DEFAULT_OUTFITS } from "../../shared/look";
import { Character } from "../life/char";
import { EDGE } from "./iso";

const dark = (hex: string, k = 0.35) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(v * (1 - k));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

/** 초당 열 번쯤 흐르는 시각(ms): 리본·장수의 손짓. 움직임을 줄이면 멈춘다. */
function useClock() {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    const id = setInterval(() => setT(performance.now() - start), 100);
    return () => clearInterval(id);
  }, []);
  return t;
}

/** 포장 상자 한 칸(가운데 x+0.5, y+0.5). 받는 사람에게는 리본이 살짝 흔들린다. */
export function PresentBox({ x, y, toMe }: { x: number; y: number; toMe: boolean }) {
  const t = useClock();
  const [cx, cy] = proj(x + 0.5, y + 0.5, 0);
  const paper = "#F3A6B8";
  const ribbon = "#FFF4C8";
  const wob = toMe ? Math.sin(t / 260) * 1.2 : 0;
  // 정육면체 상자: 윗면, 왼쪽 면, 오른쪽 면(화면 좌표, 반 칸 크기)
  const s = 9;
  const h = 11;
  const top = `${cx},${cy - h - s} ${cx + s * 1.4},${cy - h - s * 0.3} ${cx},${cy - h + s * 0.4} ${cx - s * 1.4},${cy - h - s * 0.3}`;
  const left = `${cx - s * 1.4},${cy - h - s * 0.3} ${cx},${cy - h + s * 0.4} ${cx},${cy + s * 0.4} ${cx - s * 1.4},${cy - s * 0.3}`;
  const right = `${cx},${cy - h + s * 0.4} ${cx + s * 1.4},${cy - h - s * 0.3} ${cx + s * 1.4},${cy - s * 0.3} ${cx},${cy + s * 0.4}`;
  return (
    <g>
      <ellipse cx={cx} cy={cy + 1} rx={16} ry={6} fill="rgba(40,30,20,0.16)" />
      <polygon points={left} fill={paper} stroke={dark(paper)} strokeWidth={0.8} strokeLinejoin="round" />
      <polygon points={right} fill={dark(paper, 0.12)} stroke={dark(paper)} strokeWidth={0.8} strokeLinejoin="round" />
      <polygon points={top} fill="#F8C2CF" stroke={dark(paper)} strokeWidth={0.8} strokeLinejoin="round" />
      {/* 리본 띠 */}
      <path d={`M ${cx - s * 0.7} ${cy - h + s * 0.05} L ${cx - s * 0.7} ${cy + s * 0.05} M ${cx + s * 0.7} ${cy - h + s * 0.05} L ${cx + s * 0.7} ${cy + s * 0.05}`} stroke={ribbon} strokeWidth={2.2} />
      <path d={`M ${cx - s * 0.7} ${cy - h - s * 0.65} L ${cx + s * 0.7} ${cy - h + s * 0.05} M ${cx + s * 0.7} ${cy - h - s * 0.65} L ${cx - s * 0.7} ${cy - h + s * 0.05}`} stroke={ribbon} strokeWidth={2.2} />
      {/* 리본 매듭 */}
      <g transform={`rotate(${wob.toFixed(1)} ${cx} ${cy - h - s * 0.3})`}>
        <ellipse cx={cx - 4} cy={cy - h - s * 0.3 - 3} rx={4} ry={2.6} fill={ribbon} stroke={dark(ribbon)} strokeWidth={EDGE} transform={`rotate(-25 ${cx - 4} ${cy - h - s * 0.3 - 3})`} />
        <ellipse cx={cx + 4} cy={cy - h - s * 0.3 - 3} rx={4} ry={2.6} fill={ribbon} stroke={dark(ribbon)} strokeWidth={EDGE} transform={`rotate(25 ${cx + 4} ${cy - h - s * 0.3 - 3})`} />
        <circle cx={cx} cy={cy - h - s * 0.3 - 2} r={1.8} fill={ribbon} stroke={dark(ribbon)} strokeWidth={EDGE} />
      </g>
      {toMe && <circle cx={cx + 11} cy={cy - h - 9} r={2.4} fill="#E5484D" stroke="#fff" strokeWidth={0.8} />}
    </g>
  );
}

const PEDDLER_LOOK = { char: "char_cat", hood: "hood_cat", color: "color_choco", hat: null, glasses: null, outfits: { ...DEFAULT_OUTFITS, day: null } };

/** 장수의 수레: 차양(비는 노랑, 눈은 하늘), 바퀴, 상자들. 옆에 장수(초코색 고양이)가 선다. */
export function PeddlerStall({ x, y, sky }: { x: number; y: number; sky: "rain" | "snow" }) {
  const t = useClock();
  const awning = sky === "snow" ? "#BFE0F4" : "#F7D24A";
  const wood = "#B07A4E";
  const [cx, cy] = proj(x + 0.5, y + 0.5, 0);
  const wheel = (dx: number) => <ellipse cx={cx + dx} cy={cy + 2} rx={3.6} ry={4.2} fill="#5C4636" stroke="#3E2F24" strokeWidth={0.7} />;
  const stripes = Array.from({ length: 5 }, (_, i) => i);
  return (
    <g>
      <ellipse cx={cx} cy={cy + 3} rx={22} ry={7} fill="rgba(40,30,20,0.16)" />
      {/* 수레 몸통 */}
      <polygon points={`${cx - 18},${cy - 8} ${cx + 18},${cy - 8} ${cx + 16},${cy + 1} ${cx - 16},${cy + 1}`} fill={wood} stroke={dark(wood)} strokeWidth={0.8} strokeLinejoin="round" />
      <rect x={cx - 14} y={cy - 14} width={9} height={6} rx={1} fill="#E9C9A0" stroke={dark("#E9C9A0")} strokeWidth={EDGE} />
      <rect x={cx - 3} y={cy - 15} width={8} height={7} rx={1} fill="#F3A6B8" stroke={dark("#F3A6B8")} strokeWidth={EDGE} />
      <rect x={cx + 7} y={cy - 13} width={8} height={5} rx={1} fill="#9FD3C7" stroke={dark("#9FD3C7")} strokeWidth={EDGE} />
      {wheel(-12)}
      {wheel(12)}
      {/* 기둥과 차양 */}
      <line x1={cx - 16} y1={cy - 8} x2={cx - 16} y2={cy - 34} stroke={dark(wood)} strokeWidth={1.4} />
      <line x1={cx + 16} y1={cy - 8} x2={cx + 16} y2={cy - 34} stroke={dark(wood)} strokeWidth={1.4} />
      <path d={`M ${cx - 21} ${cy - 32} L ${cx + 21} ${cy - 32} L ${cx + 18} ${cy - 41} L ${cx - 18} ${cy - 41} Z`} fill={awning} stroke={dark(awning)} strokeWidth={0.8} strokeLinejoin="round" />
      {stripes.map((i) => (
        <path key={i} d={`M ${cx - 21 + i * 8.4} ${cy - 32} q 4.2 4 8.4 0`} fill={i % 2 ? "#FFFFFF" : awning} stroke={dark(awning)} strokeWidth={EDGE} />
      ))}
      {/* 장수 */}
      <g transform={`translate(${(proj(x + 0.95, y + 0.25, 0)[0] - cx).toFixed(1)} 0)`}>
        <Character id="peddler" v={{ x: x + 0.5, y: y + 0.55, z: 0, face: Math.PI / 4, pose: "wave", t, look: PEDDLER_LOOK, blink: t % 4200 < 130, outfit: sky === "snow" ? "outfit_snow_red" : "outfit_rain_yellow" }} />
      </g>
    </g>
  );
}
