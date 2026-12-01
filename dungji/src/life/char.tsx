// 둥지에 사는 사람 하나의 그림: 동물 후드를 쓴 작은 사람. 방의 물건과 같은 비스듬한 그림이다.
//
// 몸을 작은 입체(공, 원판, 막대)로 짓고 방 좌표에서 화면으로 옮겨 그린다(shared/iso.ts 의 proj). 그래서 어느 쪽을
// 보든(방향은 끊김 없는 각도) 같은 사람으로 돌아 보인다. 얼굴·눈·안경은 머리 공 위에 붙은 판으로, 그 판이 화면 쪽을
// 볼 때만 그린다. 얼굴판은 늘 조금 화면 쪽으로 돌려 둔다(옆을 볼 때도 얼굴이 조금 보이게: 그림의 약속).
//
// 방 좌표: x 는 화면 오른쪽 아래, y 는 왼쪽 아래, z 는 위. 화면에서 앞(보는 사람 쪽)은 x + y + z 가 큰 쪽이다.
// 보는 방향 face 는 바닥 위의 각도: 0 은 +x(오른쪽 아래), π/2 는 +y(왼쪽 아래), π/4 는 화면 아래(정면).

import type { ReactNode } from "react";
import { COLORS, type Look } from "../../shared/look";
import { proj } from "../../shared/iso";
import { SpriteCharacter } from "./sprite";
import { PetSprite } from "./pet";

/** 손으로 그린 캐릭터 그림(src/life/sprite.tsx)을 쓴다. 주소의 ?chars=classic 이면 코드로 그린 사람(이 파일). */
export const DRAWN = typeof location === "undefined" || new URLSearchParams(location.search).get("chars") !== "classic";

export type Pose =
  | "stand"
  | "walk"
  | "sit"
  | "floor"
  | "sleep"
  | "eat"
  | "happy"
  | "wave"
  | "hug"
  | "five"
  | "poked"
  | "dress"
  | "water"
  | "read"
  | "play"
  | "dance"
  | "look"
  | "wait"
  /** 업혀 있다(업어 주기) */
  | "ride"
  /** 바닥에 누웠다(무릎베개): lie 가 발에서 머리로 가는 화면 각도 */
  | "lie";

export type Bubble = "zz" | "heart" | "!" | "…" | "note" | "yum" | "star" | "?" | "bowl";

/** 함께 키우는 동물의 모습: 종류와 옷 */
export interface PetLook {
  kind: "cat" | "dog";
  wear: string | null;
}

/** 캐릭터의 돌봄 상태(hungry 1 출출·2 배고파, dirt 1 꼬질꼬질·2 아주, sad 시무룩) */
export interface CareCond {
  hungry: 0 | 1 | 2;
  dirt: 0 | 1 | 2;
  sad: boolean;
}

export interface CharView {
  /** 발이 닿은 자리(방 좌표, 칸)와 그 높이(바닥 0, 앉은 자리면 앉는 판의 높이) */
  x: number;
  y: number;
  z: number;
  /** 보는 방향(바닥 위의 각도, 라디안) */
  face: number;
  pose: Pose;
  /** 이 몸짓을 시작하고 흐른 시간(ms): 걷기·손 흔들기의 박자 */
  t: number;
  look: Look;
  /** 눈을 감은 순간(깜빡임) */
  blink?: boolean;
  /** 기념일 고깔모자(모자 대신) */
  party?: boolean;
  bubble?: Bubble | null;
  /** 흐리게(떠나는 손님, 잡아 끄는 중) */
  fade?: number;
  /** 이 옷으로 그린다(옷장의 미리 보기). 없으면 지금 상황에 고른 옷 */
  outfit?: string | null;
  /** 누운 몸의 방향: 발에서 머리로 가는 화면 각도(도) */
  lie?: number;
  /** 잠든 사람의 누운 그림 기울기(도, src/life/sprite.tsx 의 LIE_TILT 와 같은 뜻): 손으로 그린 침대가 그림대로 정한 자세. 없으면 LIE_TILT */
  tilt?: number;
  /** 함께 키우는 동물이면 그 종류와 옷 */
  pet?: PetLook;
  /** 캐릭터가 지금 받는 돌봄(도시락과 '냠', 비누 거품, 음표) */
  care?: "feed" | "wash" | "play";
  /** 캐릭터의 돌봄 상태(꼬질꼬질하면 날파리) */
  cond?: CareCond;
}

type V3 = [number, number, number];

const SKIN = "#FBE3D3";
const SKIN_EDGE = "#E7B9A2";
const BLUSH = "#F4A6A0";
const EYE = "#3A2E2A";
const MOUTH = "#C2675F";
const INK = "#2E3438";
const VIEW: V3 = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)];
/** 공의 화면 반지름(px/칸): 가로, 세로 */
const RX = Math.SQRT2 * 28;
const RY = Math.sqrt(1176);
const HEAD_R = 0.3;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const S = (p: V3) => proj(p[0], p[1], p[2]);
const depth = (p: V3) => p[0] + p[1] + p[2];
/** 방향(길이 있는 벡터)의 화면 위 길이 */
const M = (d: V3): [number, number] => [28 * (d[0] - d[1]), 14 * (d[0] + d[1]) - 28 * d[2]];
const r1 = (n: number) => Math.round(n * 10) / 10;

function shadeHex(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const t = amt > 0 ? 255 : 0;
  const k = Math.abs(amt);
  return `rgb(${c.map((v) => Math.round(v + (t - v) * k)).join(",")})`;
}

/** 판의 법선 n 에 맞춘 판 안의 두 축: 옆(sideHint 쪽)과 위. 법선을 화면 쪽으로 기울였어도 판이 바르게 보인다. */
function plate(n: V3, sideHint: V3): { side: V3; up: V3 } {
  const side = norm(add(sideHint, mul(n, -dot(sideHint, n))));
  return { side, up: norm(cross(n, side)) };
}

/** 공 위에 붙은 판(얼굴, 배) 안의 좌표로 그리는 변환: 안에서 (1, 0) 은 side, (0, 1) 은 아래쪽 */
function decal(center: V3, side: V3, up: V3, rho: number) {
  const [a, b] = M(mul(side, rho));
  const [c, d] = M(mul(up, -rho));
  const [e, f] = S(center);
  return `matrix(${r1(a * 100) / 100},${r1(b * 100) / 100},${r1(c * 100) / 100},${r1(d * 100) / 100},${r1(e)},${r1(f)})`;
}

interface Part {
  d: number;
  node: ReactNode;
}

/** 머리의 틀: 가운데, 위, 얼굴이 보는 쪽, 오른쪽 */
interface Head {
  c: V3;
  up: V3;
  fwd: V3;
  side: V3;
}

function ears(h: Head, look: Look, col: (typeof COLORS)[string], out: Part[]) {
  const R = HEAD_R;
  const at = (f: number, s: number, u: number) => add(h.c, mul(norm(add(add(mul(h.fwd, f), mul(h.side, s)), mul(h.up, u))), R * 0.96));
  const facing = dot(h.fwd, VIEW) > 0.05;
  const stroke = col.shade;
  for (const sgn of [-1, 1]) {
    switch (look.hood) {
      case "hood_bear":
      case "hood_sheep": {
        if (look.hood === "hood_sheep") break;
        const p = at(-0.08, 0.62 * sgn, 0.78);
        const [x, y] = S(p);
        const inner = add(p, mul(h.fwd, 0.03));
        const [ix, iy] = S(inner);
        out.push({
          d: depth(p),
          node: (
            <g key={`ear${sgn}`}>
              <ellipse cx={x} cy={y} rx={4.8} ry={4.4} fill={col.base} stroke={stroke} strokeWidth={0.7} />
              {facing && <ellipse cx={ix} cy={iy} rx={2.6} ry={2.3} fill={col.light} />}
            </g>
          ),
        });
        break;
      }
      case "hood_cat": {
        const b1 = at(-0.25, 0.32 * sgn, 0.9);
        const b2 = at(0.22, 0.72 * sgn, 0.62);
        const tip = add(h.c, mul(norm(add(add(mul(h.fwd, 0.02), mul(h.side, 0.68 * sgn)), mul(h.up, 1))), R * 1.32));
        const pts = [b1, tip, b2].map(S);
        const mid = add(mul(add(b1, b2), 0.5), mul(h.fwd, 0.01));
        const inner = [add(mul(b1, 0.7), mul(mid, 0.3)), add(mul(tip, 0.72), mul(mid, 0.28)), add(mul(b2, 0.7), mul(mid, 0.3))].map(S);
        out.push({
          d: depth(tip) - 0.05,
          node: (
            <g key={`ear${sgn}`}>
              <polygon points={pts.map((p) => p.join(",")).join(" ")} fill={col.base} stroke={stroke} strokeWidth={0.7} strokeLinejoin="round" />
              {facing && <polygon points={inner.map((p) => p.join(",")).join(" ")} fill="#F6C1C0" />}
            </g>
          ),
        });
        break;
      }
      case "hood_rabbit": {
        const base = at(-0.05, 0.36 * sgn, 0.94);
        const tip = add(base, add(mul(h.up, 0.5), add(mul(h.side, 0.1 * sgn), mul(h.fwd, -0.06))));
        const [bx, by] = S(base);
        const [tx, ty] = S(tip);
        const len = Math.hypot(tx - bx, ty - by);
        const ang = (Math.atan2(ty - by, tx - bx) * 180) / Math.PI + 90;
        const cx = (bx + tx) / 2;
        const cy = (by + ty) / 2;
        out.push({
          d: depth(base) - 0.02,
          node: (
            <g key={`ear${sgn}`} transform={`rotate(${r1(ang)} ${r1(cx)} ${r1(cy)})`}>
              <ellipse cx={cx} cy={cy} rx={3.6} ry={len / 2 + 2.5} fill={col.base} stroke={stroke} strokeWidth={0.7} />
              {facing && <ellipse cx={cx} cy={cy + 0.8} rx={1.7} ry={len / 2} fill="#F6C1C0" />}
            </g>
          ),
        });
        break;
      }
      case "hood_frog": {
        const p = at(0.3, 0.4 * sgn, 0.86);
        const [x, y] = S(p);
        const look2 = add(p, mul(h.fwd, 0.05));
        const [px, py] = S(look2);
        out.push({
          d: depth(p),
          node: (
            <g key={`ear${sgn}`}>
              <circle cx={x} cy={y} r={4.6} fill={col.base} stroke={stroke} strokeWidth={0.7} />
              <circle cx={x + (px - x) * 0.4} cy={y + (py - y) * 0.4 - 0.3} r={3} fill="#fff" />
              {facing && <circle cx={x + (px - x) * 0.9} cy={y + (py - y) * 0.9 - 0.2} r={1.5} fill={EYE} />}
            </g>
          ),
        });
        break;
      }
      case "hood_dino":
        break;
      case "hood_chick":
        break;
    }
  }
  if (look.hood === "hood_chick") {
    const p = at(0.05, 0, 1);
    const [x, y] = S(p);
    out.push({
      d: depth(p),
      node: (
        <g key="tuft" fill="none" stroke={col.shade} strokeWidth={1.3} strokeLinecap="round">
          <path d={`M ${x} ${y + 1} q -1 -5 -4 -6`} />
          <path d={`M ${x} ${y + 1} q 0 -5 1 -7`} />
          <path d={`M ${x} ${y + 1} q 2 -4 5 -4`} />
        </g>
      ),
    });
  }
  if (look.hood === "hood_dino") {
    // 머리 꼭대기에서 뒤통수로 내려가는 뿔 셋
    [
      [0.25, 1],
      [-0.35, 0.9],
      [-0.85, 0.45],
    ].forEach(([f, u], i) => {
      const n = norm(add(mul(h.fwd, f), mul(h.up, u)));
      const base = add(h.c, mul(n, R * 0.95));
      const tip = add(h.c, mul(n, R * 1.3));
      const tang = norm(cross(h.side, n));
      const a = S(add(base, mul(tang, 0.07)));
      const b = S(add(base, mul(tang, -0.07)));
      const t = S(tip);
      out.push({
        d: depth(base) - 0.03,
        node: <polygon key={`spike${i}`} points={[a, t, b].map((p) => p.join(",")).join(" ")} fill={col.light} stroke={col.shade} strokeWidth={0.6} strokeLinejoin="round" />,
      });
    });
  }
  if (look.hood === "hood_sheep") {
    for (const sgn of [-1, 1]) {
      const p = at(0.1, 0.92 * sgn, 0.05);
      const [x, y] = S(p);
      out.push({
        d: depth(p) - 0.01,
        node: (
          <g key={`horn${sgn}`}>
            <circle cx={x} cy={y} r={3.4} fill="#E6D3B3" stroke="#B39B76" strokeWidth={0.7} />
            <path d={`M ${x - 1.6} ${y} a 1.6 1.6 0 1 1 1.6 1.6`} fill="none" stroke="#B39B76" strokeWidth={0.7} />
          </g>
        ),
      });
    }
  }
}

function hat(h: Head, look: Look, party: boolean, out: Part[], id: string) {
  const R = HEAD_R;
  const key = party ? "hat_party" : look.hat;
  if (!key) return;
  const top = add(h.c, mul(h.up, R));
  const dTop = depth(top) + 0.4;
  switch (key) {
    case "hat_party": {
      const base = add(h.c, mul(h.up, R * 0.72));
      const apex = add(base, mul(h.up, 0.42));
      const [bx, by] = S(base);
      const [ax, ay] = S(apex);
      const w = 0.16 * RX;
      out.push({
        d: dTop,
        node: (
          <g key="hat">
            <path d={`M ${bx - w} ${by} L ${ax} ${ay} L ${bx + w} ${by} Q ${bx} ${by + 4} ${bx - w} ${by} Z`} fill="#F7C948" stroke="#C99A1E" strokeWidth={0.7} strokeLinejoin="round" />
            <path d={`M ${bx - w * 0.55} ${by - (by - ay) * 0.32} L ${bx + w * 0.62} ${by - (by - ay) * 0.4} M ${bx - w * 0.28} ${by - (by - ay) * 0.64} L ${bx + w * 0.3} ${by - (by - ay) * 0.68}`} stroke="#E0625A" strokeWidth={1.6} strokeLinecap="round" />
            <circle cx={ax} cy={ay} r={2.2} fill="#E0625A" />
          </g>
        ),
      });
      return;
    }
    case "hat_beret": {
      const c = add(h.c, add(mul(h.up, R * 0.9), mul(h.side, 0.06)));
      const n = norm(add(h.up, mul(h.side, 0.35)));
      const s2 = norm(cross(n, h.fwd));
      const f2 = norm(cross(s2, n));
      const [sx, sy] = S(add(c, mul(n, 0.05)));
      out.push({
        d: dTop,
        node: (
          <g key="hat">
            <g transform={decal(c, s2, f2, R * 0.82)}>
              <circle r={1} fill="#D9665B" stroke="#A9473F" strokeWidth={0.7} vectorEffect="non-scaling-stroke" />
            </g>
            <path d={`M ${sx} ${sy} l 0.4 -2.6`} stroke="#A9473F" strokeWidth={1.4} strokeLinecap="round" />
          </g>
        ),
      });
      return;
    }
    case "hat_cap": {
      const fs = norm(cross(h.up, h.side));
      const visorC = add(h.c, add(mul(h.up, R * 0.46), mul(h.fwd, R * 0.92)));
      const [bx, by] = S(add(h.c, mul(h.up, R * 1.04)));
      out.push({ d: dTop, node: <g key="hat">{skullcap(h, id, "cap", 0.42, "#5B8FB0", "#3D6A86")}<circle cx={bx} cy={by} r={1.4} fill="#3D6A86" /></g> });
      out.push({
        d: depth(visorC) + 0.35,
        node: (
          <g key="visor" transform={decal(visorC, h.side, fs, R * 0.62)}>
            <path d="M -1 0 A 1 0.95 0 0 0 1 0 Z" fill="#3D6A86" stroke="#2D5068" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
          </g>
        ),
      });
      return;
    }
    case "hat_ribbon": {
      const p = add(h.c, mul(norm(add(add(mul(h.up, 0.75), mul(h.side, 0.62)), mul(h.fwd, 0.1))), R * 1.02));
      const [x, y] = S(p);
      out.push({
        d: depth(p) + 0.2,
        node: (
          <g key="hat" fill="#F08BA0" stroke="#C9657A" strokeWidth={0.6} strokeLinejoin="round">
            <path d={`M ${x} ${y} L ${x - 6} ${y - 4} L ${x - 6.5} ${y + 3} Z`} />
            <path d={`M ${x} ${y} L ${x + 6} ${y - 4} L ${x + 6.5} ${y + 3} Z`} />
            <circle cx={x} cy={y} r={1.9} />
          </g>
        ),
      });
      return;
    }
    case "hat_crown": {
      const colors = ["#F3A6B4", "#FFFFFF", "#F7C948", "#B8A6E0", "#F3A6B4", "#FFFFFF", "#F7C948", "#B8A6E0", "#9FD3C7"];
      colors.forEach((c, i) => {
        const a = (i / colors.length) * Math.PI * 2;
        const n = norm(add(add(mul(h.fwd, Math.cos(a) * 0.82), mul(h.side, Math.sin(a) * 0.82)), mul(h.up, 0.62)));
        const p = add(h.c, mul(n, R * 1.02));
        if (dot(n, VIEW) < -0.35) return;
        const [x, y] = S(p);
        out.push({
          d: dTop - 0.2 + depth(p) * 0.001,
          node: (
            <g key={`fl${i}`}>
              <circle cx={x} cy={y} r={2.3} fill={c} stroke="rgba(120,90,80,.45)" strokeWidth={0.5} />
              <circle cx={x} cy={y} r={0.8} fill="#F7C948" />
            </g>
          ),
        });
      });
      return;
    }
    case "hat_beanie": {
      const [px, py] = S(add(h.c, mul(h.up, R * 1.16)));
      out.push({
        d: dTop,
        node: (
          <g key="hat">
            {skullcap(h, id, "bn", 0.46, "#E0625A", "#A9473F", "#F3EFE7")}
            <circle cx={px} cy={py} r={3.1} fill="#F3EFE7" stroke="#C9C1B2" strokeWidth={0.6} />
          </g>
        ),
      });
      return;
    }
    case "hat_santa": {
      // 흰 띠를 두른 빨간 모자: 꼭지가 옆으로 처져 끝에 흰 방울
      const [cx, cy] = S(add(h.c, mul(h.up, R * 0.98)));
      const [px, py] = S(add(h.c, add(mul(h.up, R * 1.12), mul(h.side, R * 0.66))));
      out.push({
        d: dTop,
        node: (
          <g key="hat">
            {skullcap(h, id, "st", 0.4, "#D9443C", "#A8322C", "#FFFFFF")}
            <path d={`M ${r1(cx - 4)} ${r1(cy + 1)} Q ${r1((cx + px) / 2)} ${r1(cy - 5)} ${r1(px)} ${r1(py)} Q ${r1((cx + px) / 2 + 1)} ${r1(cy + 1)} ${r1(cx + 4)} ${r1(cy + 1.5)} Z`} fill="#D9443C" stroke="#A8322C" strokeWidth={0.6} strokeLinejoin="round" />
            <circle cx={px} cy={py} r={2.8} fill="#FFFFFF" stroke="#D8D4CC" strokeWidth={0.6} />
          </g>
        ),
      });
      return;
    }
  }
}

/** 머리 윗부분을 덮는 모자(털모자, 야구 모자): 머리 공의 at 높이 둘레선 위쪽을 칠하고, band 가 있으면 둘레선에 띠를 두른다. */
function skullcap(h: Head, id: string, key: string, at: number, fill: string, edge: string, band?: string): ReactNode {
  const [x, y] = S(h.c);
  const rx = HEAD_R * RX * 1.03;
  const ry = HEAD_R * RY * 1.09;
  const [cx, cy] = S(add(h.c, mul(h.up, HEAD_R * at)));
  const brx = rx * Math.sqrt(1 - at * at) * 1.02;
  const bry = brx * 0.36;
  const top = y - ry - 6;
  const region = `M ${r1(cx - brx - 12)} ${r1(cy)} L ${r1(cx - brx)} ${r1(cy)} A ${r1(brx)} ${r1(bry)} 0 0 0 ${r1(cx + brx)} ${r1(cy)} L ${r1(cx + brx + 12)} ${r1(cy)} L ${r1(cx + brx + 12)} ${r1(top)} L ${r1(cx - brx - 12)} ${r1(top)} Z`;
  const arc = `M ${r1(cx - brx)} ${r1(cy)} A ${r1(brx)} ${r1(bry)} 0 0 0 ${r1(cx + brx)} ${r1(cy)}`;
  return (
    <>
      <clipPath id={`${key}-r-${id}`}>
        <path d={region} />
      </clipPath>
      <clipPath id={`${key}-h-${id}`}>
        <ellipse cx={x} cy={y} rx={rx} ry={ry} />
      </clipPath>
      <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={fill} stroke={edge} strokeWidth={0.7} clipPath={`url(#${key}-r-${id})`} />
      <g clipPath={`url(#${key}-h-${id})`}>
        {band ? <path d={arc} fill="none" stroke={band} strokeWidth={3.4} /> : <path d={arc} fill="none" stroke={edge} strokeWidth={0.8} />}
      </g>
    </>
  );
}

/** 얼굴판 안(가운데 0, 반지름 1)의 눈·볼·입·안경 */
function faceMarks(pose: Pose, blink: boolean, glasses: string | null): ReactNode {
  const closed = blink || pose === "sleep";
  const smile = pose === "happy" || pose === "hug" || pose === "five" || pose === "dance" || pose === "dress";
  const eye = (x: number) =>
    closed || smile ? (
      <path key={x} d={closed ? `M ${x - 0.17} -0.02 q 0.17 0.13 0.34 0` : `M ${x - 0.17} 0.04 q 0.17 -0.2 0.34 0`} fill="none" stroke={EYE} strokeWidth={0.09} strokeLinecap="round" />
    ) : (
      <g key={x}>
        <ellipse cx={x} cy={-0.02} rx={0.1} ry={0.14} fill={EYE} />
        <circle cx={x - 0.03} cy={-0.07} r={0.035} fill="#fff" />
      </g>
    );
  const mouth =
    pose === "eat" ? (
      <ellipse cx={0} cy={0.34} rx={0.09} ry={0.08} fill={MOUTH} />
    ) : pose === "poked" ? (
      <ellipse cx={0} cy={0.34} rx={0.07} ry={0.09} fill={MOUTH} />
    ) : pose === "wait" ? (
      <path d="M -0.1 0.36 q 0.1 -0.06 0.2 0" fill="none" stroke={MOUTH} strokeWidth={0.07} strokeLinecap="round" />
    ) : (
      <path d={smile ? "M -0.13 0.27 q 0.13 0.16 0.26 0" : "M -0.09 0.3 q 0.09 0.08 0.18 0"} fill={smile ? MOUTH : "none"} stroke={MOUTH} strokeWidth={0.07} strokeLinecap="round" />
    );
  return (
    <>
      <ellipse cx={-0.52} cy={0.22} rx={0.16} ry={0.1} fill={BLUSH} opacity={0.75} />
      <ellipse cx={0.52} cy={0.22} rx={0.16} ry={0.1} fill={BLUSH} opacity={0.75} />
      {eye(-0.34)}
      {eye(0.34)}
      {mouth}
      {glasses === "glasses_round" && (
        <g fill="rgba(255,255,255,.18)" stroke="#6B4E36" strokeWidth={0.06}>
          <circle cx={-0.34} cy={-0.02} r={0.25} />
          <circle cx={0.34} cy={-0.02} r={0.25} />
          <path d="M -0.09 -0.04 q 0.09 -0.07 0.18 0" fill="none" />
        </g>
      )}
      {glasses === "glasses_sun" && (
        <g>
          <rect x={-0.62} y={-0.2} width={0.5} height={0.34} rx={0.12} fill={INK} />
          <rect x={0.12} y={-0.2} width={0.5} height={0.34} rx={0.12} fill={INK} />
          <path d="M -0.12 -0.1 L 0.12 -0.1" stroke={INK} strokeWidth={0.06} />
          <path d="M -0.5 -0.12 l 0.12 0" stroke="#fff" strokeWidth={0.05} opacity={0.6} />
        </g>
      )}
      {glasses === "glasses_heart" && (
        <g fill="#F08BA0" stroke="#C9657A" strokeWidth={0.04} opacity={0.92}>
          {[-0.36, 0.36].map((x) => (
            <path key={x} d={`M ${x} 0.16 C ${x - 0.34} -0.02 ${x - 0.2} -0.3 ${x} -0.14 C ${x + 0.2} -0.3 ${x + 0.34} -0.02 ${x} 0.16 Z`} />
          ))}
          <path d="M -0.12 -0.08 L 0.12 -0.08" fill="none" stroke="#C9657A" strokeWidth={0.05} />
        </g>
      )}
      {glasses === "glasses_alien" && (
        <g fill="#151515" stroke="#2EE31A" strokeWidth={0.07}>
          <ellipse cx={-0.36} cy={-0.03} rx={0.25} ry={0.13} transform="rotate(22 -0.36 -0.03)" />
          <ellipse cx={0.36} cy={-0.03} rx={0.25} ry={0.13} transform="rotate(-22 0.36 -0.03)" />
          <path d="M -0.13 0.02 Q 0 -0.04 0.13 0.02" fill="none" />
        </g>
      )}
    </>
  );
}

export function bubbleNode(kind: Bubble, x: number, y: number, t: number): ReactNode {
  const bob = Math.sin(t / 260) * 0.8;
  if (kind === "heart") {
    return (
      <g pointerEvents="none">
        {[0, 1, 2].map((i) => {
          const k = ((t / 1400 + i / 3) % 1 + 1) % 1;
          const hx = x + (i - 1) * 5 + Math.sin(k * 6 + i) * 1.5;
          const hy = y - k * 14;
          const s = 3.4 + (1 - k) * 1.2;
          return (
            <path
              key={i}
              d={`M ${hx} ${hy + s * 0.45} C ${hx - s * 0.7} ${hy - s * 0.05} ${hx - s * 0.35} ${hy - s * 0.6} ${hx} ${hy - s * 0.22} C ${hx + s * 0.35} ${hy - s * 0.6} ${hx + s * 0.7} ${hy - s * 0.05} ${hx} ${hy + s * 0.45} Z`}
              fill="#F0627E"
              opacity={1 - k * 0.8}
            />
          );
        })}
      </g>
    );
  }
  if (kind === "star") {
    return (
      <g pointerEvents="none" fill="#F7C948">
        {[0, 1, 2, 3].map((i) => {
          const a = (i / 4) * Math.PI * 2 + t / 500;
          const rr = 9 + Math.sin(t / 180 + i) * 2;
          const sx = x + Math.cos(a) * rr;
          const sy = y + 6 + Math.sin(a) * rr * 0.5;
          return <path key={i} d={`M ${sx} ${sy - 2.6} L ${sx + 0.8} ${sy - 0.8} L ${sx + 2.6} ${sy} L ${sx + 0.8} ${sy + 0.8} L ${sx} ${sy + 2.6} L ${sx - 0.8} ${sy + 0.8} L ${sx - 2.6} ${sy} L ${sx - 0.8} ${sy - 0.8} Z`} />;
        })}
      </g>
    );
  }
  if (kind === "bowl") {
    // 빈 밥그릇: 배고픈 동물이 바라는 것
    return (
      <g pointerEvents="none" transform={`translate(${r1(x)} ${r1(y + bob)})`}>
        <rect x={-8} y={-9} width={16} height={12} rx={6} fill="rgba(255,255,255,.95)" stroke="rgba(0,0,0,.14)" strokeWidth={0.6} />
        <path d="M -1.6 2.9 L 0 5.2 L 1.6 2.9 Z" fill="rgba(255,255,255,.95)" />
        <path d="M -4.6 -4.2 h 9.2 a 4.6 3.6 0 0 1 -9.2 0 Z" fill="#E9A46A" stroke="#9A5B2E" strokeWidth={0.7} strokeLinejoin="round" />
        <path d="M -4.6 -4.2 h 9.2" stroke="#9A5B2E" strokeWidth={0.9} strokeLinecap="round" />
      </g>
    );
  }
  const text = kind === "zz" ? "Z z" : kind === "note" ? "♪" : kind === "yum" ? "냠" : kind;
  const w = kind === "zz" ? 15 : kind === "yum" ? 13 : 10;
  return (
    <g pointerEvents="none" transform={`translate(${r1(x)} ${r1(y + bob)})`}>
      <rect x={-w / 2} y={-8.5} width={w} height={11} rx={5.5} fill="rgba(255,255,255,.95)" stroke="rgba(0,0,0,.14)" strokeWidth={0.6} />
      <path d="M -1.6 2.3 L 0 4.6 L 1.6 2.3 Z" fill="rgba(255,255,255,.95)" />
      <text x={0} y={0} textAnchor="middle" fontSize={kind === "note" ? 9 : 7.5} fontWeight={700} fill={kind === "!" ? "#E0625A" : "#3A4448"} style={{ fontFamily: "var(--font-sans)" }}>
        {text}
      </text>
    </g>
  );
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** 사람 하나를 그린다. 돌려주는 것은 방 화면 좌표의 그림 한 덩어리다. */
/**
 * 그릴 몫: 없으면 다, body 는 몸만(앉거나 누운 가구의 그림 조각 사이에 끼울 때), bubble 은 말풍선만(그 가구 그림 위에 따로).
 * 이불 조각이 누운 사람의 말풍선을 덮지 않게 나눠 그린다.
 */
export type CharPart = "body" | "bubble";

export function Character({ v, id, part }: { v: CharView; id: string; part?: CharPart }) {
  if (v.pet) return <PetSprite v={v} part={part} />;
  const body = DRAWN ? <SpriteCharacter v={v} part={part} /> : <ShapeCharacter v={v} id={id} part={part} />;
  // 돌봄의 소품과 날파리는 말풍선과 같은 층(앉은 가구 그림 위)에 그린다
  if (part === "body" || (!v.care && !v.cond?.dirt)) return body;
  return (
    <>
      {body}
      <CareFx v={v} />
    </>
  );
}

/** 몸짓이 끝나기 조금 전부터 소품이 흐려진다(EMOTE_MS 의 feed·wash·play 2600·2600·2800 안쪽) */
const CARE_FADE = 2200;

/**
 * 캐릭터 둘레의 돌봄 그림(화면 좌표): 밥을 먹으면 앞에 연 도시락(먹을수록 밥이 준다), 씻으면 몸 둘레에서 피어오르는
 * 비누 거품, 놀면 둘레로 떠오르는 음표. 꼬질꼬질하면 머리 둘레를 도는 날파리(아주 지저분하면 둘). 캐릭터 그림에는
 * 손대지 않는다.
 */
function CareFx({ v }: { v: CharView }) {
  const [fx, fy] = proj(v.x, v.y, v.z);
  const lying = v.pose === "sleep" || v.pose === "lie";
  const headY = fy - (lying ? 14 : 46);
  const t = v.t;
  const fade = (end: number) => (t > CARE_FADE ? Math.max(0, 1 - (t - CARE_FADE) / Math.max(1, end - CARE_FADE)) : 1);
  let props: ReactNode = null;
  if (v.care === "feed") {
    // 연 도시락: 칸 셋(밥·반찬·반찬), 젓가락. 먹을수록 밥이 준다.
    const eaten = Math.min(1, Math.max(0, (t - 600) / 1600));
    const bx = fx + 11;
    const by = fy - (lying ? 6 : 18);
    props = (
      <g pointerEvents="none" opacity={fade(2600)}>
        <rect x={bx - 7} y={by - 3} width={14} height={8} rx={1.6} fill="#E9A46A" stroke="#9A5B2E" strokeWidth={0.7} />
        <rect x={bx - 6} y={by - 2} width={6.4} height={6} rx={1} fill="#FFFDF6" />
        <rect x={bx - 6} y={by - 2 + 6 * eaten} width={6.4} height={6 * (1 - eaten)} rx={1} fill="#FFFFFF" stroke="#E3DDD0" strokeWidth={0.3} />
        <rect x={bx + 1} y={by - 2} width={4.6} height={2.8} rx={0.8} fill="#F29A3F" />
        <rect x={bx + 1} y={by + 1.2} width={4.6} height={2.8} rx={0.8} fill="#7FB069" />
        <line x1={bx + 3} y1={by - 9} x2={bx + 7.5} y2={by - 1} stroke="#93633F" strokeWidth={0.8} strokeLinecap="round" />
        <line x1={bx + 4.6} y1={by - 9.4} x2={bx + 8.6} y2={by - 1.6} stroke="#93633F" strokeWidth={0.8} strokeLinecap="round" />
      </g>
    );
  } else if (v.care === "wash") {
    props = (
      <g pointerEvents="none" fill="rgba(255,255,255,.92)" stroke="#9CC3DE" strokeWidth={0.6} opacity={fade(2600)}>
        {[
          [-14, -10, 0],
          [-9, -30, 0.14],
          [0, -40, 0.28],
          [10, -32, 0.42],
          [15, -14, 0.56],
          [-4, -20, 0.7],
          [7, -8, 0.84],
        ].map(([x, y, d], i) => {
          const k = ((t / 1100 + d) % 1 + 1) % 1;
          return <circle key={i} cx={fx + x + Math.sin(k * 6 + i) * 1.2} cy={fy + (lying ? y * 0.4 : y) - k * 7} r={1.6 + (i % 3) * 0.7} opacity={1 - k * 0.7} />;
        })}
      </g>
    );
  } else if (v.care === "play") {
    props = (
      <g pointerEvents="none" fill="#3A4448" opacity={fade(2800)}>
        {[0, 1, 2].map((i) => {
          const k = ((t / 1300 + i / 3) % 1 + 1) % 1;
          const x = fx + (i - 1) * 13 + Math.sin(k * 5 + i) * 2;
          const y = headY - 4 - k * 14;
          return (
            <text key={i} x={x} y={y} fontSize={8} fontWeight={700} textAnchor="middle" opacity={1 - k} style={{ fontFamily: "var(--font-sans)" }}>
              {i === 1 ? "♫" : "♪"}
            </text>
          );
        })}
      </g>
    );
  }
  const dirt = v.cond?.dirt ?? 0;
  const flies =
    dirt > 0 && v.care !== "wash" ? (
      <g pointerEvents="none">
        {Array.from({ length: dirt }, (_, i) => {
          const a = v.t / 240 + i * Math.PI;
          const x = fx + Math.cos(a) * 14;
          const y = headY + Math.sin(a * 1.3) * 3.6;
          const flap = Math.abs(Math.sin(v.t / 30 + i)) * 0.8 + 0.6;
          return (
            <g key={i}>
              <ellipse cx={x - 1.3} cy={y - 1.4} rx={1.3} ry={flap} fill="rgba(255,255,255,.85)" stroke="rgba(58,46,42,.45)" strokeWidth={0.3} />
              <ellipse cx={x + 1.3} cy={y - 1.4} rx={1.3} ry={flap} fill="rgba(255,255,255,.85)" stroke="rgba(58,46,42,.45)" strokeWidth={0.3} />
              <circle cx={x} cy={y} r={1.4} fill="#3A2E2A" />
            </g>
          );
        })}
      </g>
    ) : null;
  return (
    <>
      {props}
      {flies}
    </>
  );
}

/** 코드로 그린 사람(입체 조각): 손그림이 없는 몸짓·옷을 시험할 때 */
function ShapeCharacter({ v, id, part }: { v: CharView; id: string; part?: CharPart }) {
  const col = COLORS[v.look.color] ?? COLORS.color_cream;
  const pose = v.pose;
  const t = v.t;
  const sitting = pose === "sit" || pose === "eat" || pose === "read" || pose === "floor" || pose === "wait";
  let face = v.face;
  if (pose === "dress") face += (Math.min(t, 1400) / 1400) * Math.PI * 2;
  const fwd2: V3 = [Math.cos(face), Math.sin(face), 0];
  const side: V3 = [-Math.sin(face), Math.cos(face), 0];
  // 몸짓에 따른 높이: 걸을 때 통통, 기쁠 때 폴짝
  const walkPh = (t / 1000) * Math.PI * 2 * 1.9;
  let lift = 0;
  if (pose === "walk") lift = Math.abs(Math.sin(walkPh)) * 0.025;
  if (pose === "happy" || pose === "five") lift = Math.abs(Math.sin(t / 260)) * 0.14;
  if (pose === "poked") lift = Math.max(0, Math.sin(Math.min(t, 500) / 160)) * 0.12;
  if (pose === "dance") lift = Math.abs(Math.sin(t / 300)) * 0.06;
  const sway = pose === "dance" ? Math.sin(t / 600) * 0.05 : 0;
  const breathe = pose === "stand" || pose === "look" || pose === "wait" ? Math.sin(t / 700) * 0.008 : 0;
  const L = (f: number, s: number, u: number): V3 => [v.x + fwd2[0] * f + side[0] * (s + sway), v.y + fwd2[1] * f + side[1] * (s + sway), v.z + u + lift];
  const parts: Part[] = [];
  const stroke = col.shade;

  // 그림자: 앉거나 누우면 그 판 위가 아니라 사람 아래 바닥에
  const shadowAt = S([v.x, v.y, sitting && pose !== "floor" && pose !== "wait" ? v.z : v.z]);
  const shadow = pose === "sleep" ? null : <ellipse key="sh" cx={shadowAt[0]} cy={shadowAt[1]} rx={10 - lift * 20} ry={4.6 - lift * 10} fill="rgba(40,30,20,0.2)" />;

  if (pose === "sleep") {
    // 이불 밖으로 머리만: 베개 위에 누운 얼굴. 위는 머리맡(-fwd), 얼굴은 천장을 본다.
    const up = mul(fwd2, -1);
    const n = norm(add([0, 0, 1], mul(VIEW, 0.5)));
    const head: Head = { c: L(0, 0, 0.16), up: norm(add(up, [0, 0, 0.35])), fwd: n, side };
    sleepHead(head, v, col, parts, id);
    parts.sort((a, b) => a.d - b.d);
    const [bx, by] = S(add(head.c, [0, 0, 0.5]));
    return (
      <g opacity={v.fade ?? 1}>
        {part !== "bubble" && parts.map((p) => p.node)}
        {part !== "body" && v.bubble && bubbleNode(v.bubble, bx, by, t)}
      </g>
    );
  }

  // ── 다리와 발 ──
  for (const sgn of [-1, 1]) {
    let hip: V3;
    let foot: V3;
    if (sitting) {
      hip = L(0.02, 0.085 * sgn, pose === "floor" || pose === "wait" ? 0.1 : 0.06);
      foot = pose === "wait" ? L(0.2, 0.09 * sgn, 0.14) : L(0.26, 0.095 * sgn, pose === "floor" ? 0.05 : -0.02);
    } else {
      const swing = pose === "walk" ? Math.sin(walkPh) * 0.085 * sgn : pose === "dance" ? Math.sin(t / 300) * 0.03 * sgn : 0;
      const up = pose === "walk" ? Math.max(0, Math.cos(walkPh) * sgn) * 0.035 : 0;
      hip = L(0, 0.085 * sgn, 0.16);
      foot = L(swing, 0.09 * sgn, 0.035 + up);
    }
    const [hx, hy] = S(hip);
    const [fx, fy] = S(foot);
    parts.push({
      d: depth(foot) - 0.12,
      node: (
        <g key={`leg${sgn}`}>
          <line x1={hx} y1={hy} x2={fx} y2={fy} stroke={stroke} strokeWidth={6.4} strokeLinecap="round" />
          <line x1={hx} y1={hy} x2={fx} y2={fy} stroke={col.base} strokeWidth={5} strokeLinecap="round" />
          <ellipse cx={fx} cy={fy + 0.6} rx={3.2} ry={2.3} fill={shadeHex("#8A6B57", 0)} stroke="#6E5444" strokeWidth={0.6} />
        </g>
      ),
    });
  }

  // ── 몸 ──
  const bodyC = L(0, 0, sitting ? 0.27 : 0.36 + breathe);
  const [bx, by] = S(bodyC);
  const bodyRx = 0.2 * RX;
  const bodyRy = 0.27 * 28 + 1.5;
  parts.push({
    d: depth(bodyC),
    node: (
      <g key="body">
        <path
          d={`M ${bx - bodyRx * 0.78} ${by - bodyRy * 0.85} Q ${bx} ${by - bodyRy * 1.15} ${bx + bodyRx * 0.78} ${by - bodyRy * 0.85} Q ${bx + bodyRx * 1.12} ${by + bodyRy * 0.3} ${bx + bodyRx * 0.95} ${by + bodyRy * 0.78} Q ${bx} ${by + bodyRy * 1.08} ${bx - bodyRx * 0.95} ${by + bodyRy * 0.78} Q ${bx - bodyRx * 1.12} ${by + bodyRy * 0.3} ${bx - bodyRx * 0.78} ${by - bodyRy * 0.85} Z`}
          fill={col.base}
          stroke={stroke}
          strokeWidth={0.7}
          strokeLinejoin="round"
        />
      </g>
    ),
  });
  // 배(앞을 볼 때)
  const bellyN = norm(add(fwd2, mul(VIEW, 0.5)));
  const bellyVis = dot(bellyN, VIEW);
  if (bellyVis > 0.1) {
    const bc = add(bodyC, mul(bellyN, 0.14));
    const bp = plate(bellyN, side);
    parts.push({
      d: depth(bodyC) + 0.01,
      node: (
        <g key="belly" transform={decal(bc, bp.side, bp.up, 0.12)}>
          <ellipse cx={0} cy={0.15} rx={0.9} ry={1} fill={col.light} />
        </g>
      ),
    });
  }

  // ── 꼬리 ──
  const tailP = L(-0.2, 0, sitting ? 0.16 : 0.27);
  const [tx, ty] = S(tailP);
  const tail: ReactNode =
    v.look.hood === "hood_cat" ? (
      (() => {
        const tip = S(L(-0.36, 0.08, sitting ? 0.42 : 0.5));
        return (
          <g key="tail">
            <path d={`M ${tx} ${ty} Q ${(tx + tip[0]) / 2 + 6} ${(ty + tip[1]) / 2 + 2} ${tip[0]} ${tip[1]}`} fill="none" stroke={stroke} strokeWidth={4.2} strokeLinecap="round" />
            <path d={`M ${tx} ${ty} Q ${(tx + tip[0]) / 2 + 6} ${(ty + tip[1]) / 2 + 2} ${tip[0]} ${tip[1]}`} fill="none" stroke={col.base} strokeWidth={2.8} strokeLinecap="round" />
          </g>
        );
      })()
    ) : v.look.hood === "hood_dino" ? (
      (() => {
        const tip = S(L(-0.42, 0, sitting ? 0.05 : 0.08));
        const a = S(L(-0.18, 0.08, sitting ? 0.2 : 0.28));
        const b = S(L(-0.18, -0.08, sitting ? 0.1 : 0.14));
        return <polygon key="tail" points={[a, tip, b].map((p) => p.join(",")).join(" ")} fill={col.base} stroke={stroke} strokeWidth={0.7} strokeLinejoin="round" />;
      })()
    ) : v.look.hood === "hood_frog" ? null : (
      <circle key="tail" cx={tx} cy={ty} r={v.look.hood === "hood_rabbit" || v.look.hood === "hood_sheep" ? 3.4 : 2.8} fill={v.look.hood === "hood_rabbit" || v.look.hood === "hood_sheep" ? "#FBFBF8" : col.base} stroke={stroke} strokeWidth={0.6} />
    );
  if (tail) parts.push({ d: depth(tailP) - 0.02, node: tail });

  // ── 팔과 손 ──
  const hands = handsFor(pose, t, sitting);
  for (const sgn of [-1, 1] as const) {
    const sh = L(0.0, 0.17 * sgn, sitting ? 0.42 : 0.52);
    const [hf, hs, hu] = hands[sgn === -1 ? 0 : 1];
    const hand = L(hf, hs * sgn, hu);
    const [ax, ay] = S(sh);
    const [px, py] = S(hand);
    parts.push({
      d: depth(lerpV(sh, hand, 0.6)) + 0.02,
      node: (
        <g key={`arm${sgn}`}>
          <line x1={ax} y1={ay} x2={px} y2={py} stroke={stroke} strokeWidth={5.2} strokeLinecap="round" />
          <line x1={ax} y1={ay} x2={px} y2={py} stroke={col.base} strokeWidth={3.8} strokeLinecap="round" />
          <circle cx={px} cy={py} r={2.2} fill={SKIN} stroke={SKIN_EDGE} strokeWidth={0.5} />
        </g>
      ),
    });
  }

  // ── 들고 있는 것 ──
  const prop = propFor(pose, t, L);
  if (prop) parts.push(prop);

  // ── 머리 ──
  const nod = pose === "wait" ? -0.25 : pose === "read" ? -0.18 : pose === "eat" ? Math.max(0, Math.sin(t / 400)) * -0.1 : 0;
  const headUp = norm(add([0, 0, 1], mul(fwd2, nod)));
  const headFwd = norm(add(fwd2, [0, 0, -nod * 0.6]));
  const head: Head = { c: L(0.01, 0, (sitting ? 0.74 : 0.84) + breathe * 2), up: headUp, fwd: headFwd, side };
  drawHead(head, v, col, parts, id);

  parts.sort((a, b) => a.d - b.d);
  const [hx, hy] = S(add(head.c, [0, 0, HEAD_R + 0.38]));
  return (
    <g opacity={v.fade ?? 1}>
      {part !== "bubble" && shadow}
      {part !== "bubble" && parts.map((p) => p.node)}
      {part !== "body" && v.bubble && bubbleNode(v.bubble, hx, hy, t)}
    </g>
  );
}

const lerpV = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** 몸짓마다 두 손의 자리(몸 기준: 앞, 옆, 높이). [왼손(-), 오른손(+)] */
function handsFor(pose: Pose, t: number, sitting: boolean): [V3, V3] {
  const base = sitting ? 0.22 : 0.3;
  switch (pose) {
    case "walk": {
      const s = Math.sin((t / 1000) * Math.PI * 2 * 1.9) * 0.08;
      return [
        [s, 0.23, base],
        [-s, 0.23, base],
      ];
    }
    case "happy":
      return [
        [0.04, 0.3, 0.76 + Math.sin(t / 260) * 0.03],
        [0.04, 0.3, 0.76 + Math.sin(t / 260) * 0.03],
      ];
    case "wave":
      return [
        [0.03, 0.23, base],
        [0.1, 0.27 + Math.sin(t / 110) * 0.06, 0.8],
      ];
    case "hug":
      return [
        [0.27, 0.13, 0.46],
        [0.27, 0.13, 0.46],
      ];
    case "five":
      return [
        [0.03, 0.23, base],
        [0.2, 0.16, 0.9],
      ];
    case "poked":
      return [
        [0.06, 0.28, 0.56],
        [0.06, 0.28, 0.56],
      ];
    case "eat": {
      const k = Math.max(0, Math.sin(t / 400));
      return [
        [0.16, 0.12, 0.24],
        [lerp(0.16, 0.18, k), lerp(0.13, 0.04, k), lerp(0.26, 0.58, k)],
      ];
    }
    case "read":
      return [
        [0.2, 0.09, 0.38],
        [0.2, 0.09, 0.38],
      ];
    case "water":
      return [
        [0.03, 0.23, base],
        [0.26, 0.1, 0.4],
      ];
    case "play": {
      const k = Math.sin(t / 150);
      return [
        [0.26, 0.12, 0.42 + k * 0.03],
        [0.26, 0.12, 0.42 - k * 0.03],
      ];
    }
    case "dance": {
      const k = Math.sin(t / 300);
      return [
        [0.05, 0.28, k > 0 ? 0.78 : 0.34],
        [0.05, 0.28, k > 0 ? 0.34 : 0.78],
      ];
    }
    case "wait":
      return [
        [0.2, 0.1, 0.28],
        [0.2, 0.1, 0.28],
      ];
    case "look":
      return [
        [-0.06, 0.2, base + 0.02],
        [-0.06, 0.2, base + 0.02],
      ];
    case "sit":
    case "floor":
      return [
        [0.16, 0.13, 0.24],
        [0.16, 0.13, 0.24],
      ];
    default:
      return [
        [0.03, 0.24, base],
        [0.03, 0.24, base],
      ];
  }
}

function propFor(pose: Pose, t: number, L: (f: number, s: number, u: number) => V3): Part | null {
  if (pose === "read") {
    const p = L(0.24, 0, 0.42);
    const [x, y] = S(p);
    return {
      d: depth(p) + 0.05,
      node: (
        <g key="prop">
          <path d={`M ${x - 6} ${y - 3} L ${x} ${y - 1.5} L ${x + 6} ${y - 3} L ${x + 6} ${y + 3} L ${x} ${y + 4.5} L ${x - 6} ${y + 3} Z`} fill="#F3EFE7" stroke="#B9A98F" strokeWidth={0.6} />
          <path d={`M ${x} ${y - 1.5} L ${x} ${y + 4.5}`} stroke="#B9A98F" strokeWidth={0.6} />
          <path d={`M ${x - 6.6} ${y - 3.4} L ${x - 6.6} ${y + 3.2} L ${x} ${y + 5.2} L ${x + 6.6} ${y + 3.2} L ${x + 6.6} ${y - 3.4}`} fill="none" stroke="#5B8FB0" strokeWidth={1} />
        </g>
      ),
    };
  }
  if (pose === "water") {
    const p = L(0.3, 0.1, 0.4);
    const [x, y] = S(p);
    const pour = Math.sin(t / 300) > -0.3;
    return {
      d: depth(p) + 0.05,
      node: (
        <g key="prop">
          <rect x={x - 4} y={y - 4} width={8} height={6.5} rx={1.6} fill="#7FB8D9" stroke="#4E88A8" strokeWidth={0.6} />
          <path d={`M ${x + 3.5} ${y - 1} L ${x + 9} ${y - 4.5}`} stroke="#4E88A8" strokeWidth={1.4} strokeLinecap="round" />
          {pour && (
            <g fill="#7FC4E8">
              <circle cx={x + 9.5} cy={y - 1 + ((t / 8) % 6)} r={0.9} />
              <circle cx={x + 10.5} cy={y + 2 + ((t / 8 + 3) % 6)} r={0.8} />
            </g>
          )}
        </g>
      ),
    };
  }
  if (pose === "eat") {
    const k = Math.max(0, Math.sin(t / 400));
    const p = L(lerp(0.18, 0.2, k), lerp(0.13, 0.04, k), lerp(0.3, 0.62, k));
    const [x, y] = S(p);
    return {
      d: depth(p) + 0.06,
      node: <circle key="prop" cx={x} cy={y - 1} r={2} fill="#E7B74A" stroke="#B88A12" strokeWidth={0.5} />,
    };
  }
  return null;
}

function drawHead(h: Head, v: CharView, col: (typeof COLORS)[string], parts: Part[], id: string) {
  const [x, y] = S(h.c);
  const rx = HEAD_R * RX;
  const ry = HEAD_R * RY * 1.06;
  const faceN = norm(add(h.fwd, mul(VIEW, 0.42)));
  const vis = dot(faceN, VIEW);
  const fp = plate(faceN, h.side);
  const faceC = add(h.c, mul(faceN, HEAD_R * 0.8));
  const hd = depth(h.c);
  parts.push({
    d: hd,
    node: (
      <g key="head">
        <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={col.base} stroke={col.shade} strokeWidth={0.7} />
        <clipPath id={`hc-${id}`}>
          <ellipse cx={x} cy={y} rx={rx - 0.4} ry={ry - 0.4} />
        </clipPath>
        <g clipPath={`url(#hc-${id})`}>
          {/* 오른쪽 아래의 그늘: 빛은 늘 왼쪽 위에서 */}
          <ellipse cx={x + rx * 0.35} cy={y + ry * 0.4} rx={rx * 0.95} ry={ry * 0.8} fill={col.shade} opacity={0.18} />
          {vis > 0.06 && (
            <g transform={decal(faceC, fp.side, fp.up, HEAD_R * 0.62)}>
              {v.look.hood === "hood_sheep" &&
                Array.from({ length: 12 }, (_, i) => {
                  const a = (i / 12) * Math.PI * 2;
                  return <circle key={i} cx={Math.cos(a) * 1.12} cy={Math.sin(a) * 1.08} r={0.3} fill="#FBF7EE" stroke="#D9CFBE" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />;
                })}
              <ellipse rx={1} ry={0.94} fill={SKIN} stroke={col.shade} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
              {faceMarks(v.pose, Boolean(v.blink), v.look.glasses)}
            </g>
          )}
        </g>
        <ellipse cx={x - rx * 0.42} cy={y - ry * 0.5} rx={rx * 0.22} ry={ry * 0.14} fill="#fff" opacity={0.32} />
      </g>
    ),
  });
  ears(h, v.look, col, parts);
  if (v.pose !== "sleep" || v.party) hat(h, v.look, Boolean(v.party), parts, id);
}

function sleepHead(h: Head, v: CharView, col: (typeof COLORS)[string], parts: Part[], id: string) {
  drawHead(h, v, col, parts, id);
}
