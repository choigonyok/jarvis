// 방 안의 사람 하나: 움직임(Stage)이 프레임마다 내는 모습을 그린다. 방(Room)은 이 그림을 가리는 순서의 자리에만 둔다.

import { Pointer } from "lucide-react";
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
  /** 이름표를 누르면 하는 일(우리 블라썸의 상대: 콕 찌르기). 있으면 이름표가 흰 알약에 등불색 단추가 된다. */
  go?: { label: string; run: () => void };
  onTap?: (id: string, at: { x: number; y: number }) => void;
  /**
   * full: 그림과 누르는 곳을 함께. draw: 몸 그림만(앉은 물건의 도형 사이에 끼울 때 - 물건 단추 안이라 화면 읽기에서 숨는다),
   * hit: 누르는 곳과 말풍선(그 사람을 물건 바깥 층에서 누르고 읽게, 말풍선은 이불 같은 물건 조각에 덮이지 않게).
   */
  mode?: "full" | "draw" | "hit";
}

export const ActorNode = memo(function ActorNode({ stage, id, label, tag, go, onTap, mode = "full" }: Props) {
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
  // 누르는 이름표: 사람 단추 안이 아니라 그 옆에 둔다(단추 안의 단추가 되지 않게). 앉아 있어 그림과 누르는 곳이 나뉘면 누르는 곳(위 층)과 함께.
  const goTag =
    tag && go
      ? (() => {
          const w = tag.length * 8.2 + 34;
          const run = () => go.run();
          return (
            <g
              className="actor-tag room-tappable"
              role="button"
              tabIndex={0}
              aria-label={go.label}
              opacity={v.fade ?? 1}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                run();
              }}
              onKeyDown={(e: KeyboardEvent<SVGGElement>) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                run();
              }}
            >
              <rect className="actor-tag-pill" x={tx - w / 2} y={ty - 16} width={w} height={21} rx={10.5} />
              <text className="actor-tag-name" x={tx - w / 2 + 11} y={ty - 2.2} fontSize={8.8} fontWeight={700} style={{ fontFamily: "var(--font-sans)" }}>
                {tag}
              </text>
              <circle className="actor-tag-go" cx={tx + w / 2 - 11} cy={ty - 5.5} r={8} />
              <Pointer className="actor-tag-icon" x={tx + w / 2 - 16} y={ty - 10.5} width={10} height={10} strokeWidth={2.4} aria-hidden />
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
      {mode === "full" && tag && !go && (
        <g pointerEvents="none" opacity={v.fade ?? 1}>
          <rect x={tx - tag.length * 3.4 - 5} y={ty - 9} width={tag.length * 6.8 + 10} height={12} rx={6} fill="rgba(38,48,45,.78)" />
          <text x={tx} y={ty - 0.5} textAnchor="middle" fontSize={7.6} fontWeight={600} fill="#fff" style={{ fontFamily: "var(--font-sans)" }}>
            {tag}
          </text>
        </g>
      )}
    </g>
  );
  return goTag ? (
    <>
      {body}
      {goTag}
    </>
  ) : (
    body
  );
});
