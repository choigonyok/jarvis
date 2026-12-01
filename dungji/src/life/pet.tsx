// 함께 키우는 동물(고양이·강아지)의 그림: 방 물건과 같은 규칙(바탕색, 선은 바탕색을 35% 어둡게)으로 도형을 쌓는다.
// 네 대각선 방향은 앞(오른쪽 아래)과 뒤(오른쪽 위) 두 가지를 그리고 왼쪽은 좌우로 뒤집는다. 자면 몸을 둥글게 만다.

import { proj } from "../../shared/iso";
import { petWearDef, type PetKind } from "../../shared/goods";
import type { CharPart, CharView } from "./char";
import { bubbleNode } from "./char";
import { dirOf } from "./sprite";

const FUR: Record<PetKind, { body: string; ear: string; belly: string }> = {
  cat: { body: "#F1C79B", ear: "#E5A77A", belly: "#FFF1DE" },
  dog: { body: "#E9D3B3", ear: "#B98E68", belly: "#FFF6E8" },
};

/** 선 색: 바탕색을 35% 어둡게 */
function ink(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const k = 0.65;
  const r = Math.round(((n >> 16) & 255) * k);
  const g = Math.round(((n >> 8) & 255) * k);
  const b = Math.round((n & 255) * k);
  return `rgb(${r},${g},${b})`;
}

export function PetSprite({ v, part }: { v: CharView; part?: CharPart }) {
  const pet = v.pet!;
  const fur = FUR[pet.kind];
  const dir = dirOf(v.face);
  const front = dir === "se" || dir === "sw";
  const mirror = dir === "sw" || dir === "nw";
  const sleep = v.pose === "sleep";
  const walking = v.pose === "walk";
  const t = v.t;
  const lift = walking ? Math.abs(Math.sin((t / 1000) * Math.PI * 2 * 2.4)) * 0.05 : 0;
  const [fx, fy] = proj(v.x, v.y, v.z + lift);
  const [, gy] = proj(v.x, v.y, v.z);
  const line = { stroke: ink(fur.body), strokeWidth: 0.9, strokeLinejoin: "round" as const };
  const wear = pet.wear ? petWearDef(pet.wear) : null;
  const step = walking ? Math.sin((t / 1000) * Math.PI * 2 * 2.4) * 1.3 : 0;
  const tailWag = pet.kind === "dog" ? Math.sin(t / 140) * 18 : Math.sin(t / 700) * 8;

  let body: React.ReactNode;
  if (sleep) {
    // 둥글게 만 몸, 그 위에 얹은 머리, 감싸 돈 꼬리
    body = (
      <g>
        <ellipse cx={0} cy={-4.2} rx={8.6} ry={4.6} fill={fur.body} {...line} />
        <path d="M -7 -2.4 C -9.5 -6 -4 -9.2 1 -8.6" fill="none" {...line} stroke={ink(fur.body)} strokeWidth={2.2} strokeLinecap="round" />
        <circle cx={4.6} cy={-6.6} r={3.9} fill={fur.body} {...line} />
        {pet.kind === "cat" ? (
          <>
            <path d="M 2.6 -9.6 L 3.2 -12.4 L 5 -10.2 Z" fill={fur.ear} {...line} />
            <path d="M 5.8 -10.2 L 7.6 -12.2 L 7.9 -9.2 Z" fill={fur.ear} {...line} />
          </>
        ) : (
          <ellipse cx={2.4} cy={-7.2} rx={1.6} ry={2.6} fill={fur.ear} {...line} transform="rotate(25 2.4 -7.2)" />
        )}
        <path d="M 3.6 -6.4 q 0.8 0.6 1.6 0 M 5.6 -6.2 q 0.8 0.6 1.6 0" fill="none" stroke="#4A3A34" strokeWidth={0.6} strokeLinecap="round" />
      </g>
    );
  } else {
    const hx = front ? 5.6 : 4.2;
    const hy = -12.4;
    body = (
      <g>
        {/* 꼬리 */}
        <g transform={`rotate(${tailWag.toFixed(1)} -6.4 -8.4)`}>
          {pet.kind === "cat" ? (
            <path d="M -6.4 -8.4 C -10.4 -10 -10.6 -15.6 -8.2 -17.2" fill="none" stroke={ink(fur.body)} strokeWidth={2.6} strokeLinecap="round" />
          ) : (
            <path d="M -6.4 -8.6 C -8.8 -10.6 -9.4 -12.4 -8.6 -13.8" fill="none" stroke={ink(fur.body)} strokeWidth={2.4} strokeLinecap="round" />
          )}
          <path d={pet.kind === "cat" ? "M -6.4 -8.4 C -10.4 -10 -10.6 -15.6 -8.2 -17.2" : "M -6.4 -8.6 C -8.8 -10.6 -9.4 -12.4 -8.6 -13.8"} fill="none" stroke={fur.body} strokeWidth={1.3} strokeLinecap="round" />
        </g>
        {/* 다리 넷: 걸으면 번갈아 */}
        {[
          [-4.4, step],
          [-1.8, -step],
          [2.2, -step],
          [4.6, step],
        ].map(([x, s], i) => (
          <rect key={i} x={x - 1.1} y={-5.4 + Math.min(0, s) * 0.4} width={2.2} height={5.2} rx={1} fill={i % 2 ? fur.body : shadeFur(fur.body)} {...line} />
        ))}
        {/* 몸통과 배 */}
        <ellipse cx={0} cy={-7.6} rx={7.6} ry={4.4} fill={fur.body} {...line} />
        {front && <ellipse cx={1.8} cy={-6.2} rx={4} ry={2.2} fill={fur.belly} />}
        {/* 머리 */}
        {pet.kind === "cat" ? (
          <>
            <path d={`M ${hx - 3.6} ${hy - 2} L ${hx - 3.2} ${hy - 6.4} L ${hx - 0.6} ${hy - 3.6} Z`} fill={fur.ear} {...line} />
            <path d={`M ${hx + 0.8} ${hy - 3.8} L ${hx + 3.6} ${hy - 6.2} L ${hx + 3.8} ${hy - 1.8} Z`} fill={fur.ear} {...line} />
          </>
        ) : null}
        <circle cx={hx} cy={hy} r={4.7} fill={fur.body} {...line} />
        {pet.kind === "dog" && (
          <>
            <ellipse cx={hx - 3.9} cy={hy + 0.6} rx={1.7} ry={3.1} fill={fur.ear} {...line} transform={`rotate(14 ${hx - 3.9} ${hy + 0.6})`} />
            <ellipse cx={hx + 3.9} cy={hy + 0.6} rx={1.7} ry={3.1} fill={fur.ear} {...line} transform={`rotate(-14 ${hx + 3.9} ${hy + 0.6})`} />
          </>
        )}
        {front && (
          <g>
            <circle cx={hx - 0.2} cy={hy - 0.4} r={0.65} fill="#3A2E2A" />
            <circle cx={hx + 2.4} cy={hy - 0.2} r={0.65} fill="#3A2E2A" />
            <ellipse cx={hx + 1.3} cy={hy + 1.5} rx={pet.kind === "dog" ? 0.95 : 0.6} ry={0.5} fill={pet.kind === "dog" ? "#3A2E2A" : "#E88A8A"} />
          </g>
        )}
        {/* 옷 */}
        {wear?.key === "petwear_ribbon" && (
          <g>
            <path d={`M ${hx - 1} ${hy + 4.4} l -2.6 -1.6 l 0 3.2 Z M ${hx - 1} ${hy + 4.4} l 2.6 -1.6 l 0 3.2 Z`} fill={wear.color} stroke={ink(wear.color)} strokeWidth={0.5} />
            <circle cx={hx - 1} cy={hy + 4.4} r={0.8} fill={wear.color} />
          </g>
        )}
        {wear?.key === "petwear_scarf" && (
          <g>
            <path d={`M ${hx - 4} ${hy + 3.6} Q ${hx} ${hy + 6} ${hx + 3.6} ${hy + 3.4}`} fill="none" stroke={wear.color} strokeWidth={2.2} strokeLinecap="round" />
            <path d={`M ${hx - 2.6} ${hy + 4.6} l -1.2 3.6`} stroke={wear.color} strokeWidth={1.8} strokeLinecap="round" />
          </g>
        )}
        {wear?.key === "petwear_cone" && (
          <g>
            <path d={`M ${hx - 2.6} ${hy - 3.8} L ${hx + 0.4} ${hy - 11} L ${hx + 2.6} ${hy - 3.4} Z`} fill={wear.color} stroke={ink(wear.color)} strokeWidth={0.6} strokeLinejoin="round" />
            <circle cx={hx + 0.4} cy={hy - 11.2} r={1} fill="#fff" />
          </g>
        )}
      </g>
    );
  }
  const [bx, by] = proj(v.x, v.y, v.z + (sleep ? 0.45 : 0.8));
  return (
    <g opacity={v.fade ?? 1}>
      {part !== "bubble" && (
        <>
          <ellipse cx={fx} cy={gy} rx={sleep ? 9 : 8} ry={3.2} fill="rgba(40,30,20,0.18)" />
          <g transform={`translate(${fx.toFixed(2)} ${fy.toFixed(2)}) scale(${mirror ? -1 : 1} 1)`}>{body}</g>
        </>
      )}
      {part !== "body" && v.bubble && bubbleNode(v.bubble, bx, by, t)}
    </g>
  );
}

function shadeFur(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const k = 0.9;
  return `rgb(${Math.round(((n >> 16) & 255) * k)},${Math.round(((n >> 8) & 255) * k)},${Math.round((n & 255) * k)})`;
}
