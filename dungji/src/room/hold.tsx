// 꾹 누르기: 꾸미기 밖에서 방을 꾹 누르고 있으면 꾸미기가 열린다(물건 위면 그 물건을 들어 올린다 - src/room/Room.tsx,
// 방 어디서나 - src/room/zoom.tsx). 누르는 동안 손가락 둘레에 등불색 고리가 차오르고, 다 차면 등불이 켜지듯 한 번 번진다.

import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../ui/icons";

/**
 * 이만큼(ms) 누르고 있으면 꾸미기가 열린다. 폰의 '길게 누르기'(0.4~0.5초)보다 조금 길다: 화면이 바뀌는 일이라 생각하며
 * 누른 손가락에 열리지 않게. 1초보다는 한참 짧다: 기다린다고 느끼지 않게. 기다리는 동안은 고리가 차오르는 것을 보여 준다.
 */
export const HOLD_MS = 600;
/** 누른 지 이만큼 지나야 고리가 보인다: 그 전에 떼는 누르기(걷기, 물건·사람 누르기)에는 아무것도 비치지 않는다 */
export const HOLD_SHOW_MS = 150;
/** 이만큼(px) 움직이면 꾹 누르기가 아니라 넘기기다. 손가락은 누르고 있는 동안 조금 떨려서 마우스보다 넉넉하다. */
export const holdSlop = (pointerType: string) => (pointerType === "mouse" ? 6 : 10);

/** 고리 그림(100×100): 바탕 고리 위에 등불색 고리가 차오른다. fill 을 주면 그만큼 찬 채 멈춘 그림이다. */
function RingArt({ fill }: { fill?: number }) {
  const still = fill === undefined ? undefined : { animation: "none", strokeDashoffset: 1 - fill };
  return (
    <svg className="hold-art" viewBox="0 0 100 100" aria-hidden>
      <circle className="hold-ring-glow" cx="50" cy="50" r="40" />
      <circle className="hold-ring-track" cx="50" cy="50" r="42" />
      {/* 차오르는 고리: 호두색 가장자리 위에 등불색(흰 바탕 고리와 밝은 바닥 위에서도 보이게) */}
      <circle className="hold-ring-fill hold-ring-edge" cx="50" cy="50" r="42" pathLength={1} transform="rotate(-90 50 50)" style={still} />
      <circle className="hold-ring-fill" cx="50" cy="50" r="42" pathLength={1} transform="rotate(-90 50 50)" style={still} />
    </svg>
  );
}

/** 누르는 자리(화면 좌표)의 고리. done 이면 다 찬 고리가 한 번 번지며 사라진다. touch 면 손가락에 가리지 않게 크다. */
export function HoldRing({ x, y, touch, done }: { x: number; y: number; touch: boolean; done: boolean }) {
  return createPortal(
    <span
      className="hold-ring"
      data-touch={touch ? "" : undefined}
      data-done={done ? "" : undefined}
      style={{ left: x, top: y, "--hold-fill": `${HOLD_MS - HOLD_SHOW_MS}ms` } as CSSProperties}
      aria-hidden
    >
      <RingArt />
    </span>,
    document.body,
  );
}

/** 안내 판의 그림: 손가락 둘레에 고리가 조금 덜 찬 모습(누르고 있으면 이렇게 차오른다) */
export function HoldHint() {
  return (
    <span className="hold-hint" aria-hidden>
      <RingArt fill={0.72} />
      <Icon name="poke" className="hold-hint-hand" />
    </span>
  );
}
