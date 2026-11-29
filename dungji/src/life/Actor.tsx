// 방 안의 사람 하나: 움직임(Stage)이 프레임마다 내는 모습을 그린다. 방(Room)은 이 그림을 가리는 순서의 자리에만 둔다.

import { memo, useCallback, useSyncExternalStore, type KeyboardEvent } from "react";
import { proj } from "../../shared/iso";
import { Character } from "./char";
import type { Stage } from "./stage";

interface Props {
  stage: Stage;
  id: string;
  label: string;
  /** 머리 위 이름표(놀러 온 이웃) */
  tag?: string;
  onTap?: (id: string, at: { x: number; y: number }) => void;
  /**
   * full: 그림과 누르는 곳을 함께. draw: 그림만(앉은 물건의 도형 사이에 끼울 때 - 물건 단추 안이라 화면 읽기에서 숨는다),
   * hit: 누르는 곳만(그 사람을 물건 바깥 층에서 누르고 읽게).
   */
  mode?: "full" | "draw" | "hit";
}

export const ActorNode = memo(function ActorNode({ stage, id, label, tag, onTap, mode = "full" }: Props) {
  const sub = useCallback((cb: () => void) => stage.subscribe(id, cb), [stage, id]);
  const get = useCallback(() => stage.view(id), [stage, id]);
  const v = useSyncExternalStore(sub, get);
  if (!v) return null;
  const [hx, hy] = proj(v.x, v.y, v.z + (v.pose === "sleep" ? 0.25 : 0.72));
  const [tx, ty] = proj(v.x, v.y, v.z + (v.pose === "sleep" ? 0.9 : 1.62));
  const tap = (x: number, y: number) => onTap?.(id, { x, y });
  if (mode === "draw")
    return (
      <g pointerEvents="none" aria-hidden>
        <Character v={v} id={`a-${id}`} />
      </g>
    );
  return (
    <g
      data-actor={id}
      className={onTap ? "actor room-tappable" : "actor"}
      role={onTap ? "button" : "img"}
      tabIndex={onTap ? 0 : undefined}
      aria-label={label}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        tap(e.clientX, e.clientY);
      }}
      onKeyDown={(e: KeyboardEvent<SVGGElement>) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        const r = (e.currentTarget as SVGGElement).getBoundingClientRect();
        tap(r.left + r.width / 2, r.top + r.height / 2);
      }}
    >
      {/* 누르는 곳은 머리와 몸통만: 발밑의 먼지·꽃은 그대로 눌린다 */}
      <ellipse cx={hx} cy={hy} rx={18} ry={v.pose === "sleep" ? 15 : 25} fill="transparent" />
      {mode === "full" && (
        <g pointerEvents="none">
          <Character v={v} id={`a-${id}`} />
        </g>
      )}
      {mode === "full" && tag && (
        <g pointerEvents="none" opacity={v.fade ?? 1}>
          <rect x={tx - tag.length * 3.4 - 5} y={ty - 9} width={tag.length * 6.8 + 10} height={12} rx={6} fill="rgba(38,48,45,.78)" />
          <text x={tx} y={ty - 0.5} textAnchor="middle" fontSize={7.6} fontWeight={600} fill="#fff" style={{ fontFamily: "var(--font-sans)" }}>
            {tag}
          </text>
        </g>
      )}
    </g>
  );
});
