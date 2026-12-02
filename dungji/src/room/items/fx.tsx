// 켠 물건에 같이 쓰는 작은 그림(화면 좌표, a.dot 이나 a.add 안에서): 불빛 번짐, 피어오르는 김, 음표, 반짝임, 작은 불.
// 움직임은 src/styles.css 의 fx-* 로 한다(움직임을 줄이는 설정이면 멈춘다).

import type { CSSProperties, ReactNode } from "react";

/** 둥글게 번지는 빛의 칠(gid 는 그 물건 안에서 겹치지 않는 이름) */
export const glowDef = (gid: string, color: string, alpha = 0.7) => (
  <defs>
    <radialGradient id={gid}>
      <stop offset="0" stopColor={color} stopOpacity={alpha} />
      <stop offset="1" stopColor={color} stopOpacity={0} />
    </radialGradient>
  </defs>
);

/** (cx, cy) 둘레로 번지는 빛. flat 이 1 보다 작으면 바닥에 눕힌 타원 */
export const halo = (gid: string, cx: number, cy: number, r: number, color: string, alpha = 0.7, flat = 1) => (
  <>
    {glowDef(gid, color, alpha)}
    <ellipse cx={cx} cy={cy} rx={r} ry={r * flat} fill={`url(#${gid})`} style={{ mixBlendMode: "screen" }} pointerEvents="none" />
  </>
);

const delay = (s: number) => ({ "--fx-delay": `${s}s` }) as CSSProperties;

/** (cx, cy) 에서 피어오르는 김 n 줄기(찻잔, 냄비, 가습기) */
/** 접시에 차린 도시락(화면 좌표, 바닥 가운데가 cx, cy): 띠를 두른 뚜껑 덮은 도시락. 냉장고 시트의 도시락 그림과 같은 색이다. */
export function lunchbox(cx: number, cy: number, s = 1): ReactNode {
  return (
    <g pointerEvents="none">
      <rect x={cx - 4.4 * s} y={cy - 4 * s} width={8.8 * s} height={4.4 * s} rx={1 * s} fill="#FBE3C0" stroke="#C98A4B" strokeWidth={0.42} />
      <rect x={cx - 4.8 * s} y={cy - 5.8 * s} width={9.6 * s} height={2.2 * s} rx={0.9 * s} fill="#E58A6B" stroke="#B65E43" strokeWidth={0.42} />
      <path d={`M ${cx - 1 * s} ${cy - 5.8 * s} V ${cy + 0.4 * s}`} stroke="#F6D3A8" strokeWidth={0.9 * s} />
    </g>
  );
}

export function steam(cx: number, cy: number, n = 3, color = "rgba(255,255,255,.9)", spread = 4): ReactNode {
  return (
    <g pointerEvents="none">
      {Array.from({ length: n }, (_, i) => {
        const x = cx + (i - (n - 1) / 2) * spread;
        return (
          <path
            key={i}
            className="fx-rise"
            style={delay(i * 0.7)}
            d={`M ${x} ${cy} q -1.6 -2.4 0 -4.8 q 1.6 -2.4 0 -4.8`}
            fill="none"
            stroke={color}
            strokeWidth={1.3}
            strokeLinecap="round"
          />
        );
      })}
    </g>
  );
}

/** (cx, cy) 위로 떠오르는 음표(피아노, 레코드, 기타) */
export function notes(cx: number, cy: number, color = "#3A4448"): ReactNode {
  return (
    <g pointerEvents="none" fill={color}>
      {["♪", "♫", "♪"].map((ch, i) => (
        <text key={i} className="fx-rise" style={delay(i * 0.8)} x={cx + (i - 1) * 7} y={cy} fontSize={8} fontWeight={700} textAnchor="middle" fontFamily="var(--font-sans)">
          {ch}
        </text>
      ))}
    </g>
  );
}

/** (cx, cy) 둘레에서 번갈아 반짝이는 작은 별 셋 */
export function sparkles(cx: number, cy: number, r = 9, color = "#F7C948"): ReactNode {
  const star = (x: number, y: number, s: number) => `M ${x} ${y - s} L ${x + s * 0.3} ${y - s * 0.3} L ${x + s} ${y} L ${x + s * 0.3} ${y + s * 0.3} L ${x} ${y + s} L ${x - s * 0.3} ${y + s * 0.3} L ${x - s} ${y} L ${x - s * 0.3} ${y - s * 0.3} Z`;
  return (
    <g pointerEvents="none" fill={color}>
      {[
        [-r, -r * 0.4, 2.6],
        [r * 0.8, -r * 0.9, 2.1],
        [r * 0.3, r * 0.5, 1.8],
      ].map(([dx, dy, s], i) => (
        <path key={i} className="fx-blink" style={{ animationDelay: `${i * 0.5}s` }} d={star(cx + dx, cy + dy, s)} />
      ))}
    </g>
  );
}

/** 작은 전원 불(켜지면 빛이 조금 번진다) */
export function led(gid: string, cx: number, cy: number, color = "#5BE07A", r = 1.2): ReactNode {
  return (
    <g pointerEvents="none">
      {halo(gid, cx, cy, r * 4, color, 0.6)}
      <circle cx={cx} cy={cy} r={r} fill={color} />
    </g>
  );
}
