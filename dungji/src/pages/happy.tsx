// 캐릭터의 행복도(0~100, migrations/0009_happy.sql) 한 줄: 상대를 누르면 뜨는 판의 맨 위 돌봄 눈금 앞에 둔다.
// 내 캐릭터의 행복도는 칩 줄(src/pages/home-parts.tsx 의 StatChips)에 늘 보인다. 지금은 바뀌지 않는 값이다.

import type { Member } from "../../shared/api";
import { Icon } from "../ui/icons";

export function HappyLine({ who }: { who: Pick<Member, "happy"> }) {
  return (
    <span className="happy-line">
      <Icon name="happy" className="size-[18px]" />
      행복도
      <span className="tnum happy-value">{who.happy}</span>
    </span>
  );
}
