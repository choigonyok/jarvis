// '더 보기': 방 아래 독에 없는 칸들을 성격대로 묶어 한 시트에. 칸마다 무엇을 하는 곳인지 한 줄과, 받을 것이 있으면 그 수.

import type { HomeView } from "../../shared/api";
import { starsShown } from "../lib/stars";
import { Icon } from "../ui/icons";
import { Sheet } from "../ui/sheet";

export type MoreKind = "chronicle" | "booth" | "collection" | "gifts" | "wishes" | "pass" | "contest" | "pets" | "roomsets" | "stars";

type Row = { kind: MoreKind; icon: string; name: string; line: string; badge?: number };

/** 시즌 패스에서 지금 받을 수 있는 칸 수 */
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

/** '더 보기' 단추에 붙일 수: 열지 않은 선물과 패스에서 받을 것 */
export const moreBadge = (home: HomeView) => (home.gifts ?? 0) + passReady(home);

export function MoreSheet({ home, onOpen, onClose }: { home: HomeView; onOpen: (kind: MoreKind) => void; onClose: () => void }) {
  const gifts = home.gifts ?? 0;
  const ready = passReady(home);
  const groups: [string, Row[]][] = [
    [
      "우리 이야기",
      [
        { kind: "chronicle", icon: "history", name: "연대기", line: "함께 지낸 날과 그날의 방" },
        { kind: "booth", icon: "booth", name: "네컷", line: "둘의 모습을 네 컷 사진으로 찍어요" },
        { kind: "collection", icon: "collection", name: "도감", line: "모은 물건과 세트를 봐요" },
      ],
    ],
    [
      "주고받기",
      [
        { kind: "gifts", icon: "gift", name: "선물함", line: gifts ? `열지 않은 선물이 ${gifts}개 있어요` : "받은 선물을 여는 곳", badge: gifts },
        { kind: "wishes", icon: "heart", name: "찜", line: "갖고 싶은 것을 모으면 상대에게 보여요" },
      ],
    ],
    [
      "이번 달",
      [
        { kind: "pass", icon: "ticket", name: "시즌 패스", line: ready ? `받을 것이 ${ready}개 있어요` : "함께 지내면 쌓이는 점수로 받아요", badge: ready },
        { kind: "contest", icon: "trophy", name: "집들이", line: "이번 주 주제로 방을 내고 골라요" },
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
  if (starsShown(home)) groups.push(["별", [{ kind: "stars", icon: "star", name: "별", line: "그때만·우리만 가질 수 있는 것을 사요" }]]);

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
                    {r.badge ? (
                      <span className="tnum min-w-[22px] shrink-0 rounded-full bg-partner px-1.5 text-center text-meta leading-[22px] font-semibold text-background" aria-hidden>
                        {r.badge}
                      </span>
                    ) : null}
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
