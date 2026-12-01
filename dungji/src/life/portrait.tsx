// 방 밖에서 쓰는 사람 그림 한 장: 손으로 그린 캐릭터의 앞모습(몸 색 + 눈). 초대 카드의 빈자리, 함께 살기 시작한 날의 축하에 쓴다.
// 그림은 방과 같은 public/chars/<캐릭터>/se-<색>.png 와 그 위에 겹치는 눈(se-eyes-open.png)이다.

import { charArt, type Look } from "../../shared/look";

const CHARS = new Set(["bear", "rabbit", "cat"]);
/** 손그림이 있는 몸 색(scripts/char-sprites.mjs 가 뽑는 색). 없는 색이면 크림으로 그린다. */
const DRAWN = new Set(["color_charcoal", "color_choco", "color_coral", "color_cream", "color_lavender", "color_lemon", "color_mint", "color_palepink", "color_palesky", "color_pink", "color_sky"]);

/**
 * 사람 그림. ghost 면 아직 오지 않은 사람의 자리로, 눈 없이 옅은 회색으로 그린다.
 * hop 이면 통통 뛴다(움직임을 줄이는 설정이면 서 있다).
 */
export function Portrait({ look, className = "h-24", ghost = false, hop = false }: { look: Pick<Look, "char" | "color">; className?: string; ghost?: boolean; hop?: boolean }) {
  const name = (look.char ?? "").replace(/^char_/, "");
  const dir = `/chars/${CHARS.has(name) ? name : "cat"}`;
  const color = DRAWN.has(look.color) ? look.color : "color_cream";
  return (
    <span className={`portrait${ghost ? " is-ghost" : ""}${hop ? " is-hop" : ""} ${className}`} aria-hidden="true">
      <span className="portrait-body">
        <img src={charArt(dir, `se-${color}`)} alt="" draggable={false} />
        {!ghost && <img src={charArt(dir, "se-eyes-open")} alt="" draggable={false} />}
      </span>
    </span>
  );
}
