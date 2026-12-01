// 방 안의 사람 하나: 움직임(Stage)이 프레임마다 내는 모습을 그린다. 방(Room)은 이 그림을 가리는 순서의 자리에만 둔다.

import { memo, useCallback, useSyncExternalStore, type KeyboardEvent } from "react";
import { proj } from "../../shared/iso";
import { Character } from "./char";
import type { Stage } from "./stage";

interface Props {
  stage: Stage;
  id: string;
  label: string;
  /** 머리 위 이름표(놀러 온 이웃, 우리 블라썸의 상대) */
  tag?: string;
  /** 흰 알약 이름표(우리 블라썸의 상대). 아니면 어두운 알약(놀러 온 이웃). 이름표는 누르지 않는다(콕 찌르기는 그 사람을 눌러서). */
  light?: boolean;
  onTap?: (id: string, at: { x: number; y: number }) => void;
  /**
   * full: 그림과 누르는 곳을 함께. draw: 몸 그림만(앉은 물건의 도형 사이에 끼울 때 - 물건 단추 안이라 화면 읽기에서 숨는다),
   * hit: 누르는 곳과 말풍선(그 사람을 물건 바깥 층에서 누르고 읽게, 말풍선은 이불 같은 물건 조각에 덮이지 않게).
   */
  mode?: "full" | "draw" | "hit";
}

export const ActorNode = memo(function ActorNode({ stage, id, label, tag, light, onTap, mode = "full" }: Props) {
  const sub = useCallback((cb: () => void) => stage.subscribe(id, cb), [stage, id]);
  const get = useCallback(() => stage.view(id), [stage, id]);
  const v = useSyncExternalStore(sub, get);
  if (!v) return null;
  const [hx, hy] = proj(v.x, v.y, v.z + (v.pose === "sleep" ? 0.25 : 0.72));
  const [tx, ty] = proj(v.x, v.y, v.z + (v.pose === "sleep" ? 0.9 : 1.62));
  const tap = (x: number, y: number) => onTap?.(id, { x, y });
  // 앉거나 누운 사람: 가구 그림 조각 사이에는 몸만, 말풍선은 가구 위의 누르는 층(hit)에
  if (mode === "draw")
    return (
      <g pointerEvents="none" aria-hidden>
        <Character v={v} id={`a-${id}`} part="body" />
      </g>
    );
  // 흰 알약 이름표(우리 블라썸의 상대): 앉아 있어 그림과 누르는 곳이 나뉘면 누르는 곳(위 층)과 함께 그려 가구에 덮이지 않게
  const nameTag =
    tag && light
      ? (() => {
          const w = tag.length * 8.2 + 22;
          return (
            <g className="actor-tag" pointerEvents="none" aria-hidden opacity={v.fade ?? 1}>
              <rect className="actor-tag-pill" x={tx - w / 2} y={ty - 16} width={w} height={21} rx={10.5} />
              <text className="actor-tag-name" x={tx} y={ty - 2.2} textAnchor="middle" fontSize={8.8} fontWeight={700} style={{ fontFamily: "var(--font-sans)" }}>
                {tag}
              </text>
            </g>
          );
        })()
      : null;
  const body = (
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
      {mode === "hit" && (
        <g pointerEvents="none" aria-hidden>
          <Character v={v} id={`a-${id}`} part="bubble" />
        </g>
      )}
      {mode === "full" && tag && !light && (
        <g pointerEvents="none" opacity={v.fade ?? 1}>
          <rect x={tx - tag.length * 3.4 - 5} y={ty - 9} width={tag.length * 6.8 + 10} height={12} rx={6} fill="rgba(38,48,45,.78)" />
          <text x={tx} y={ty - 0.5} textAnchor="middle" fontSize={7.6} fontWeight={600} fill="#fff" style={{ fontFamily: "var(--font-sans)" }}>
            {tag}
          </text>
        </g>
      )}
    </g>
  );
  return nameTag ? (
    <>
      {body}
      {nameTag}
    </>
  ) : (
    body
  );
});
