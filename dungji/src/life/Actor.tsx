// 방 안의 사람 하나: 움직임(Stage)이 프레임마다 내는 모습을 그린다. 방(Room)은 이 그림을 가리는 순서의 자리에만 둔다.

import { memo, useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { proj } from "../../shared/iso";
import { Character } from "./char";
import { CHAR_PX, CHAR_Z } from "./sprite";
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
  /** 몸 그림 묶음의 id: 뒤 사람의 실루엣 mask 가 <use> 로 이 몸을 빌려 뺀다(src/room/ghosts.ts). 실루엣 사본에는 주지 않는다. */
  domId?: string;
}

export const ActorNode = memo(function ActorNode({ stage, id, label, tag, light, onTap, mode = "full", domId }: Props) {
  const sub = useCallback((cb: () => void) => stage.subscribe(id, cb), [stage, id]);
  const get = useCallback(() => stage.view(id), [stage, id]);
  const v = useSyncExternalStore(sub, get);
  if (!v) return null;
  const [hx, hy] = proj(v.x, v.y, v.z + (v.pose === "sleep" ? 0.18 : 0.53) * CHAR_Z);
  const [tx, ty] = proj(v.x, v.y, v.z + (v.pose === "sleep" ? 0.66 : 1.19) * CHAR_Z);
  const tap = (x: number, y: number) => onTap?.(id, { x, y });
  // 앉거나 누운 사람: 가구 그림 조각 사이에는 몸만, 말풍선은 가구 위의 누르는 층(hit)에
  if (mode === "draw")
    return (
      <g id={domId} pointerEvents="none" aria-hidden>
        <Character v={v} id={`a-${id}`} part="body" />
      </g>
    );
  // 흰 알약 이름표(우리 블라썸의 상대): 앉아 있어 그림과 누르는 곳이 나뉘면 누르는 곳(위 층)과 함께 그려 가구에 덮이지 않게
  const nameTag = tag && light ? <NameTag tag={tag} x={tx} y={ty} light fade={v.fade} /> : null;
  const body = (
    <g
      data-actor={id}
      data-cell={`${Math.floor(v.x)},${Math.floor(v.y)}`}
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
      <ellipse cx={hx} cy={hy} rx={0.47 * CHAR_PX} ry={(v.pose === "sleep" ? 0.39 : 0.66) * CHAR_PX} fill="transparent" />
      {mode === "full" && (
        <g id={domId} pointerEvents="none">
          <Character v={v} id={`a-${id}`} />
        </g>
      )}
      {mode === "hit" && (
        <g pointerEvents="none" aria-hidden>
          <Character v={v} id={`a-${id}`} part="bubble" />
        </g>
      )}
      {mode === "full" && tag && !light && <NameTag tag={tag} x={tx} y={ty} fade={v.fade} />}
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

/**
 * 머리 위 이름표: 알약은 글자 폭에 양옆 TAG_PAD 만큼만 둔다. 폭은 그려진 글자를 재서 정한다(한글·영문·숫자의 폭이 달라
 * 글자 수로 어림하면 영문 이름에 여백이 크게 남았다). 글꼴이 늦게 오면(글자 조각을 받는 중) 다 받은 뒤 다시 잰다.
 * light: 흰 알약(우리 블라썸의 상대), 아니면 어두운 알약(놀러 온 이웃). 글자·알약·여백을 한 비율(TAG_SCALE)로 줄여
 * 여백과 글자의 비례는 그대로 두고 크기만 작다.
 */
const TAG_SCALE = 0.8;
const TAG_PAD = 6 * TAG_SCALE;
function NameTag({ tag, x, y, light = false, fade }: { tag: string; x: number; y: number; light?: boolean; fade?: number }) {
  const size = (light ? 8.8 : 7.6) * TAG_SCALE;
  const ref = useRef<SVGTextElement>(null);
  // 재기 전의 어림: 한글 한 자는 글자 크기의 0.87배, 그 밖은 0.6배쯤(Pretendard 굵게)
  const [textW, setTextW] = useState(() => [...tag].reduce((w, ch) => w + size * (/[\u3131-\uD7A3]/.test(ch) ? 0.87 : 0.6), 0));
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.getComputedTextLength?.() ?? 0;
      if (w > 0) setTextW(w);
    };
    measure();
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    fonts?.ready.then(measure).catch(() => {});
    fonts?.addEventListener?.("loadingdone", measure);
    return () => fonts?.removeEventListener?.("loadingdone", measure);
  }, [tag]);
  const h = (light ? 17 : 12) * TAG_SCALE;
  const w = Math.max(h, textW + TAG_PAD * 2 * (light ? 1 : 0.75));
  // 알약의 가운데 높이(글자의 가운데): 알약 아래 끝이 머리 위 같은 자리(흰 알약 ty+3, 어두운 알약 ty+3)에 오게
  const mid = y + 3 - h / 2;
  return (
    <g className={light ? "actor-tag" : undefined} pointerEvents="none" aria-hidden opacity={fade ?? 1}>
      <rect className={light ? "actor-tag-pill" : undefined} x={x - w / 2} y={mid - h / 2} width={w} height={h} rx={h / 2} fill={light ? undefined : "rgba(38,48,45,.78)"} />
      <text
        ref={ref}
        className={light ? "actor-tag-name" : undefined}
        x={x}
        y={mid + size * 0.36}
        textAnchor="middle"
        fontSize={size}
        fontWeight={light ? 700 : 600}
        fill={light ? undefined : "#fff"}
        style={{ fontFamily: "var(--font-sans)" }}
      >
        {tag}
      </text>
    </g>
  );
}
