// 함께 키우는 동물(고양이·강아지)의 그림: 방 물건과 같은 규칙(바탕색, 선은 바탕색을 35% 어둡게)으로 도형을 쌓는다.
// 네 대각선 방향은 앞(오른쪽 아래)과 뒤(오른쪽 위) 두 가지를 그리고 왼쪽은 좌우로 뒤집는다. 자면 몸을 둥글게 만다.
// 돌봄 상태가 몸에 보인다: 꼬질꼬질하면 털에 얼룩(아주 지저분하면 날파리 둘), 시무룩하면 꼬리가 처지고 고개를 숙인다.
// 돌보는 순간(v.care)에는 앞에 밥그릇(먹을수록 사료가 준다), 몸 둘레에 비누 거품, 앞에서 튀는 공과 폴짝 뛰기.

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
  const care = v.care;
  const sad = Boolean(pet.sad) && !care;
  // 놀 때는 공을 따라 폴짝폴짝(처음 2.2초)
  const hop = care === "play" && t < 2200 ? Math.abs(Math.sin((t / 1000) * Math.PI * 2 * 1.4)) * 0.16 : 0;
  const lift = (walking ? Math.abs(Math.sin((t / 1000) * Math.PI * 2 * 2.4)) * 0.05 : 0) + hop;
  const [fx, fy] = proj(v.x, v.y, v.z + lift);
  const [, gy] = proj(v.x, v.y, v.z);
  const line = { stroke: ink(fur.body), strokeWidth: 0.9, strokeLinejoin: "round" as const };
  const wear = pet.wear ? petWearDef(pet.wear) : null;
  const step = walking ? Math.sin((t / 1000) * Math.PI * 2 * 2.4) * 1.3 : 0;
  // 시무룩하면 꼬리를 흔들지 않고 아래로 늘어뜨린다. 씻는 동안은 몸을 조금 떤다.
  const tailWag = sad ? -48 : pet.kind === "dog" ? Math.sin(t / 140) * 18 * (care === "play" ? 1.6 : 1) : Math.sin(t / 700) * 8;
  const shiver = care === "wash" && t < 2000 ? Math.sin(t / 38) * 0.35 : 0;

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
        {smudges(pet.dirt ?? 0, [
          [-3.4, -4.4],
          [1.6, -3],
          [-0.6, -6.6],
          [5.4, -5.2],
        ])}
      </g>
    );
  } else {
    const hx = front ? 5.6 : 4.2;
    // 시무룩하면, 밥을 먹는 동안이면 고개를 숙인다
    const eating = care === "feed" && t > 500 && t < 2300;
    const hy = -12.4 + (sad ? 1.1 : 0) + (eating ? 2.2 + Math.sin(t / 120) * 0.5 : 0);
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
        {smudges(pet.dirt ?? 0, [
          [-3.6, -8.8],
          [2.6, -6.2],
          [-0.8, -10.6],
          [-5, -6.4],
        ])}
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
        {(pet.dirt ?? 0) >= 2 && <ellipse cx={hx - 1.8} cy={hy + 1.6} rx={1.3} ry={0.8} fill={SMUDGE} />}
      </g>
    );
  }
  // 돌보는 순간의 소품(동물과 함께 뒤집힌다: 늘 동물이 보는 쪽 앞에)
  let props: React.ReactNode = null;
  if (care === "feed" && !sleep) {
    // 밥그릇과 사료: 먹을수록 알갱이가 준다
    const left = Math.max(0, 4 - Math.floor(Math.max(0, t - 600) / 400));
    props = (
      <g opacity={t > EMOTE_FADE ? Math.max(0, 1 - (t - EMOTE_FADE) / 300) : 1}>
        <ellipse cx={10.6} cy={-0.4} rx={4.4} ry={1.2} fill="rgba(40,30,20,0.16)" />
        <path d="M 6.6 -2.6 h 8 a 4 2.6 0 0 1 -8 0 Z" fill="#E9A46A" stroke="#9A5B2E" strokeWidth={0.7} strokeLinejoin="round" />
        <ellipse cx={10.6} cy={-2.6} rx={4} ry={0.9} fill="#B9773F" stroke="#9A5B2E" strokeWidth={0.6} />
        {[
          [9, -2.9],
          [10.6, -3.2],
          [12.2, -2.9],
          [10.4, -2.4],
        ]
          .slice(0, left)
          .map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={0.75} fill="#7A4A23" />
          ))}
      </g>
    );
  } else if (care === "wash") {
    // 비누 거품: 몸 둘레에서 피어올라 터진다
    props = (
      <g fill="rgba(255,255,255,.9)" stroke="#9CC3DE" strokeWidth={0.5}>
        {[
          [-6, -6, 0],
          [-2, -12, 0.15],
          [3, -13, 0.3],
          [7, -9, 0.45],
          [-8, -10, 0.6],
          [1, -5, 0.75],
          [5, -4, 0.9],
        ].map(([x, y, d], i) => {
          const k = ((t / 1100 + d) % 1 + 1) % 1;
          const end = t > 2100 ? Math.max(0, 1 - (t - 2100) / 400) : 1;
          return <circle key={i} cx={x + Math.sin(k * 6 + i) * 0.8} cy={y - k * 5} r={1 + (i % 3) * 0.45} opacity={(1 - k * 0.7) * end} />;
        })}
      </g>
    );
  } else if (care === "play" && !sleep) {
    // 공: 앞에서 두 번 튀고 굴러간다
    const k = Math.min(1, t / 2400);
    const bx = 8 + k * 6;
    const by = -1.8 - Math.abs(Math.sin(k * Math.PI * 3)) * 6 * (1 - k * 0.6);
    props = (
      <g opacity={t > EMOTE_FADE ? Math.max(0, 1 - (t - EMOTE_FADE) / 300) : 1}>
        <ellipse cx={bx} cy={-0.3} rx={1.8 - Math.min(1, (-by - 1.8) / 6) * 0.8} ry={0.5} fill="rgba(40,30,20,0.16)" />
        <circle cx={bx} cy={by} r={2.2} fill="#E5484D" stroke="#9E2A2E" strokeWidth={0.6} />
        <path d={`M ${bx - 2.1} ${by - 0.2} Q ${bx} ${by + 1.1} ${bx + 2.1} ${by - 0.2}`} fill="none" stroke="#fff" strokeWidth={0.6} />
      </g>
    );
  }
  // 아주 지저분하면 날파리 둘이 머리 둘레를 돈다
  const flies =
    (pet.dirt ?? 0) >= 2 && care !== "wash" ? (
      <g fill="#3A2E2A">
        {[0, 1].map((i) => {
          const a = v.t / 260 + i * Math.PI;
          return <circle key={i} cx={Math.cos(a) * 6 + (sleep ? 2 : 3)} cy={(sleep ? -10 : -17) + Math.sin(a * 1.3) * 2.2} r={0.55} />;
        })}
      </g>
    ) : null;
  const [bx, by] = proj(v.x, v.y, v.z + (sleep ? 0.45 : 0.8));
  return (
    <g opacity={v.fade ?? 1}>
      {part !== "bubble" && (
        <>
          <ellipse cx={fx} cy={gy} rx={sleep ? 9 : 8} ry={3.2} fill="rgba(40,30,20,0.18)" />
          <g transform={`translate(${(fx + shiver).toFixed(2)} ${fy.toFixed(2)}) scale(${mirror ? -1 : 1} 1)`}>
            {props && care === "feed" ? props : null}
            {body}
            {props && care !== "feed" ? props : null}
            {flies}
          </g>
        </>
      )}
      {part !== "body" && v.bubble && bubbleNode(v.bubble, bx, by, t)}
    </g>
  );
}

/** 몸짓이 끝나기 조금 전부터 소품이 흐려진다(EMOTE_MS 의 feed·play 2600·2800 안쪽) */
const EMOTE_FADE = 2300;
/** 털에 묻은 얼룩 색 */
const SMUDGE = "rgba(112,84,58,0.42)";

/** 얼룩: 꼬질꼬질하면 둘, 아주 지저분하면 넷 */
function smudges(level: number, at: [number, number][]) {
  if (!level) return null;
  return (
    <g fill={SMUDGE}>
      {at.slice(0, level >= 2 ? 4 : 2).map(([x, y], i) => (
        <ellipse key={i} cx={x} cy={y} rx={1.5 - (i % 2) * 0.3} ry={0.9} transform={`rotate(${i % 2 ? -18 : 14} ${x} ${y})`} />
      ))}
    </g>
  );
}

function shadeFur(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const k = 0.9;
  return `rgb(${Math.round(((n >> 16) & 255) * k)},${Math.round(((n >> 8) & 255) * k)},${Math.round((n & 255) * k)})`;
}
