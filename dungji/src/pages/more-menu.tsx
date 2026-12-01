// '더 보기'(탭 바 맨 끝): 탭 바에 없는 칸들(연대기·네컷·동물·방 저장)을 성격대로 묶어 한 시트에. 칸마다 무엇을 하는 곳인지 한 줄.
// 찜·선물함·도감·별은 상점 안에, 이벤트(시즌 패스·집들이)는 탭 바에 있다.

import type { HomeView } from "../../shared/api";
import { Icon } from "../ui/icons";
import { Sheet } from "../ui/sheet";

export type MoreKind = "chronicle" | "booth" | "pets" | "roomsets";

type Row = { kind: MoreKind; icon: string; name: string; line: string };

/** 시즌 패스에서 지금 받을 수 있는 칸 수(탭 바 '이벤트'의 점) */
export function passReady(home: HomeView) {
  const p = home.pass;
  if (!p) return 0;
  let n = 0;
  for (let lv = 1; lv <= p.level; lv++) {
    if (!p.claimed.includes(`f${lv}`)) n++;
    if (p.premium && !p.claimed.includes(`p${lv}`)) n++;
  }
  return n;
}

export function MoreSheet({ onOpen, onClose }: { onOpen: (kind: MoreKind) => void; onClose: () => void }) {
  const groups: [string, Row[]][] = [
    [
      "우리 이야기",
      [
        { kind: "chronicle", icon: "history", name: "연대기", line: "함께 지낸 날과 그날의 방" },
        { kind: "booth", icon: "booth", name: "네컷", line: "둘의 모습을 네 컷 사진으로 찍어요" },
      ],
    ],
    [
      "함께 사는 것",
      [
        { kind: "pets", icon: "paw", name: "동물", line: "고양이·강아지를 함께 키워요" },
        { kind: "roomsets", icon: "layers", name: "방 저장", line: "지금 방을 저장해 두고 계절마다 바꿔요" },
      ],
    ],
  ];

  return (
    <Sheet open onClose={onClose} title="더 보기">
      <div className="space-y-4">
        {groups.map(([title, rows]) => (
          <section key={title}>
            <h3 className="mb-1.5 px-1 text-ui font-semibold text-dim">{title}</h3>
            <ul className="divide-y divide-edge-soft overflow-hidden rounded-xl bg-glass">
              {rows.map((r) => (
                <li key={r.kind}>
                  <button type="button" className="focus-ring flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left" onClick={() => onOpen(r.kind)}>
                    <Icon name={r.icon} className="size-5 shrink-0 text-dim" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-medium">{r.name}</span>
                      <span className="block text-aside text-dim">{r.line}</span>
                    </span>
                    <Icon name="forward" className="size-4 shrink-0 text-dim" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
