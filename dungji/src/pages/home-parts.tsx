// 우리 방 화면의 조각들(DESIGN.md '화면 구조'): 머리 줄, 탭(아래 유리 막대·머리 줄 안의 알약), 오른쪽 유리 도구 줄,
// 방 위의 칩, 오늘 할 일 카드(폰은 접어서 한 장, 패드는 펼쳐서 왼쪽 위, 넓은 화면은 오른쪽 칸), 두 사람 카드,
// '오늘'·'우리 블라썸' 시트. 무엇을 할지는 Home.tsx 가 정하고, 여기서는 그리기만 한다.

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { HomeView, Me, Member } from "../../shared/api";
import { SKY_NAME } from "../../shared/places";
import { Portrait } from "../life/portrait";
import { josa } from "../lib/josa";
import { daysSince, lastSeenLine } from "../lib/time";
import { Petals, Icon, Stars as StarCount } from "../ui/icons";
import { Sheet } from "../ui/sheet";
import { HoldGuide } from "./hold-guide";
import { FirstWeek, InviteCard, nextFirst, useInviteShare } from "./invite";
import { NestPanel } from "./life";

export type Tab = "room" | "diary" | "guestbook" | "neighbors" | "stars" | "events";

export const TAB_NAMES: Record<Tab, (owner: boolean) => string> = {
  room: (owner) => (owner ? "우리 방" : "방"),
  diary: () => "일기",
  guestbook: () => "방명록",
  neighbors: () => "이웃",
  stars: () => "별",
  events: () => "이벤트",
};
const TAB_ICONS: Record<Tab, string> = { room: "home", diary: "book", guestbook: "chat", neighbors: "people", stars: "star", events: "ticket" };

/** 화면 너비: 폰(48rem 아래), 패드(80rem 아래 - 가로로 놓은 패드까지), 넓은 화면. styles.css 의 우리 방 구획과 같은 경계다. */
export type Width = "phone" | "pad" | "wide";
const PAD = "(min-width: 48rem)";
const WIDE = "(min-width: 80rem)";
function widthNow(): Width {
  if (typeof matchMedia === "undefined") return "phone";
  return matchMedia(WIDE).matches ? "wide" : matchMedia(PAD).matches ? "pad" : "phone";
}
export function useWidth(): Width {
  const [w, setW] = useState(widthNow);
  useEffect(() => {
    const qs = [matchMedia(PAD), matchMedia(WIDE)];
    const on = () => setW(widthNow());
    qs.forEach((q) => q.addEventListener("change", on));
    return () => qs.forEach((q) => q.removeEventListener("change", on));
  }, []);
  return w;
}

/** 탭: 폰·패드는 화면 아래 유리 막대(bottom), 넓은 화면과 jarvis 안은 머리 줄 안의 알약(top). 어느 쪽을 보일지는 styles.css 가 정한다. */
export function TabNav({ tabs, tab, owner, dot, onTab, place }: { tabs: Tab[]; tab: Tab; owner: boolean; dot: (t: Tab) => boolean; onTab: (t: Tab) => void; place: "top" | "bottom" }) {
  return (
    <nav aria-label="블라썸 메뉴" className={place === "bottom" ? "tabs-bottom frost" : "tabs-top"} data-count={tabs.length}>
      {tabs.map((t) => {
        const on = tab === t;
        return (
          <button key={t} type="button" onClick={() => onTab(t)} aria-current={on ? "page" : undefined} className={`tab focus-ring${on ? " is-on frost-pick" : ""}`}>
            <Icon name={TAB_ICONS[t]} className="tab-icon" />
            <span className="tab-label">{TAB_NAMES[t](owner)}</span>
            {dot(t) && (
              <span className="tab-dot">
                <span className="sr-only">새 글</span>
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

/** 캐릭터 앞모습 그림(public/chars/<캐릭터>/se-*.png, 너비 574)의 높이. 두 눈의 가운데는 가로 442, 바닥에서 460px 위다(세 캐릭터 같다). */
const ART_H: Record<string, number> = { bear: 857, rabbit: 985, cat: 912 };

/** 동그라미 안의 얼굴 하나: 그림의 얼굴(눈 가운데에서 조금 왼쪽 위) 둘레 380px 을 동그라미에 담아 머리 선이 보이게 한다. */
function Face({ member, size = 34, online }: { member: Member; size?: number; online?: boolean }) {
  const char = (member.look.char ?? "").replace(/^char_/, "");
  const h = ART_H[char] ?? ART_H.cat;
  const s = size / 380;
  const fit = { "--art-h": `${h * s}px`, "--art-x": `${size / 2 - 404 * s}px`, "--art-y": `${size / 2 - (h - 464) * s}px` } as CSSProperties;
  return (
    <span className="face" style={{ width: size, height: size }}>
      <span className="face-clip" style={fit}>
        <Portrait look={member.look} className="face-art" />
      </span>
      {online !== undefined && <span className={`face-dot${online ? " is-on" : ""}`} />}
    </span>
  );
}

/**
 * 둘의 마지막 접속: 서버가 준 때(마지막으로 둥지에 있었던 때 - 들어온 때, 마지막 창이 닫힌 때)에, 이 화면을 보는 동안
 * 나가는 것을 본 때를 더한다. 그래서 상대가 방금 나가면 다시 읽지 않아도 '마지막 접속 방금 전'이 된다.
 */
export function useLastSeen(members: Member[], onlineIds: string[]) {
  const [left, setLeft] = useState<Record<string, number>>({});
  const before = useRef(onlineIds);
  useEffect(() => {
    const gone = before.current.filter((id) => !onlineIds.includes(id));
    before.current = onlineIds;
    if (!gone.length) return;
    const t = Date.now();
    setLeft((l) => ({ ...l, ...Object.fromEntries(gone.map((id) => [id, t])) }));
  }, [onlineIds]);
  return useMemo<Record<string, number>>(() => Object.fromEntries(members.map((m) => [m.id, Math.max(m.seenAt, left[m.id] ?? 0)])), [members, left]);
}

/**
 * 머리 줄의 두 사람 얼굴(들어와 있으면 초록 점). 우리 블라썸(lastSeen 을 받을 때)에서는 얼굴에 손을 올리거나(넓은 화면)
 * 누르거나(폰) 키보드로 오면 그 아래에 작은 판이 뜬다: 이름, 그 아래 '지금 접속 중' 또는 '마지막 접속 3분 전'.
 * 이웃의 블라썸에서는 판이 없다(마지막 접속은 둘에게만 보인다). 화면 읽기에는 얼굴마다 이름과 그 한 줄로 읽힌다.
 */
export function Faces({ members, onlineIds, meId, lastSeen }: { members: Member[]; onlineIds: string[]; meId: string; lastSeen?: Record<string, number> }) {
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // 판 밖을 누르거나 Esc 면 닫는다(폰은 누른 얼굴을 다시 눌러도 닫힌다)
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  if (!lastSeen) {
    const said = members.map((m) => `${m.name}${m.id === meId ? "(나)" : ""} ${onlineIds.includes(m.id) ? "들어와 있어요" : "나가 있어요"}`).join(", ");
    return (
      <div className="faces" role="img" aria-label={said}>
        {members.map((m) => (
          <Face key={m.id} member={m} online={onlineIds.includes(m.id)} />
        ))}
      </div>
    );
  }
  return (
    <div ref={box} className="faces" role="group" aria-label="둘의 접속">
      {members.map((m) => (
        <FaceStatus
          key={m.id}
          member={m}
          me={m.id === meId}
          online={onlineIds.includes(m.id)}
          seenAt={lastSeen[m.id] ?? m.seenAt}
          open={open === m.id}
          onOpen={() => setOpen(m.id)}
          onClose={() => setOpen((o) => (o === m.id ? null : o))}
        />
      ))}
    </div>
  );
}

/** 마우스로 가리킬 수 있는 화면(손을 올리면 열린다). 폰·패드의 손가락은 누르면 열고 다시 누르거나 밖을 누르면 닫는다. */
const HOVER = "(hover: hover) and (pointer: fine)";
const canHover = () => typeof window !== "undefined" && window.matchMedia(HOVER).matches;

function FaceStatus({ member, me, online, seenAt, open, onOpen, onClose }: { member: Member; me: boolean; online: boolean; seenAt: number; open: boolean; onOpen: () => void; onClose: () => void }) {
  const id = useId();
  // 판이 열려 있는 동안 '3분 전'이 흘러가게
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [open]);
  const name = `${member.name}${me ? "(나)" : ""}`;
  return (
    <span className="face-hold" onMouseEnter={() => canHover() && onOpen()} onMouseLeave={() => canHover() && onClose()}>
      <button
        type="button"
        className="face-btn focus-ring"
        aria-label={`${name}, ${lastSeenLine(online, seenAt)}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open && !canHover() ? onClose() : onOpen())}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && onOpen()}
        onBlur={onClose}
      >
        <Face member={member} online={online} />
      </button>
      {open && (
        <span id={id} className="face-pop" aria-hidden="true">
          <span className="face-pop-name">{name}</span>
          <span className={`face-pop-line${online ? " is-on" : ""}`}>{lastSeenLine(online, seenAt, now)}</span>
        </span>
      )}
    </span>
  );
}

/** 머리 줄 아래 한 줄: 둘의 이름과 함께한 날, 혼자면 기다린다는 말 */
export function subLine(home: HomeView, owner: boolean) {
  const names = home.members.map((m) => m.name);
  if (!owner) return home.intro || (names.length ? `${names.join(", ")}의 블라썸` : "");
  if (names.length < 2) return "함께 살 사람을 기다려요";
  const pair = `${josa(names[0], "과", "와")} ${names[1]}`;
  return home.since ? `${pair}, 함께한 지 ${daysSince(home.since).toLocaleString("ko-KR")}일째` : pair;
}

/**
 * 오른쪽 유리 도구 줄: 안내(ⓘ)·상점과 '더 보기'. 꾸미기는 방을 꾹 눌러 열고(src/room/hold.tsx), ⓘ 는 그 방법을 알리는 판과
 * 길게 누를 수 없는 손을 위한 `지금 꾸미기` 단추를 연다. 넣어 두기와 옷 갈아입기는 방의 수납 가구·옷장(옷걸이)을 눌러 한다.
 * 상점 단추의 수는 열지 않은 선물(선물함은 상점 안에 있다).
 */
export function ToolRail({ badge, onDecorate, onOpen }: { badge: number; onDecorate: () => void; onOpen: (kind: "shop" | "more") => void }) {
  const [guide, setGuide] = useState(false);
  const infoRef = useRef<HTMLButtonElement>(null);
  const items: [string, string, () => void, string?][] = [
    ["info", "안내", () => setGuide((v) => !v), "꾸미기 안내"],
    ["bag", "상점", () => onOpen("shop"), badge > 0 ? `상점, 열지 않은 선물 ${badge}개` : undefined],
    ["more", "더 보기", () => onOpen("more")],
  ];
  return (
    <div className="rail frost" role="group" aria-label="블라썸에서 할 것">
      {items.map(([icon, label, run, aria]) => (
        <button
          key={icon}
          ref={icon === "info" ? infoRef : undefined}
          type="button"
          className="rail-btn focus-ring"
          onClick={run}
          aria-label={aria}
          aria-haspopup={icon === "info" ? "dialog" : undefined}
          aria-expanded={icon === "info" ? guide : undefined}
        >
          <Icon name={icon} className="rail-icon" />
          <span className="tnum rail-label">{label}</span>
          {icon === "bag" && badge > 0 && (
            <span className="tnum rail-badge" aria-hidden>
              {badge}
            </span>
          )}
        </button>
      ))}
      {guide && (
        <HoldGuide
          anchor={infoRef.current}
          onDecorate={() => {
            setGuide(false);
            onDecorate();
          }}
          onClose={(back) => {
            setGuide(false);
            if (back) infoRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/** 방 위 왼쪽의 칩 줄: 청결, 꽃잎(내역), 별, 내 캐릭터의 행복도, 오늘의 기념일, 날씨 장수 */
export function StatChips({
  home,
  owner,
  starsOn,
  happy,
  onLedger,
  onStars,
  onPeddler,
}: {
  home: HomeView;
  owner: boolean;
  starsOn: boolean;
  /** 내 캐릭터의 행복도(우리 블라썸에서만) */
  happy?: number;
  onLedger: () => void;
  onStars: () => void;
  onPeddler?: () => void;
}) {
  const clean = home.cleanliness;
  const word = clean >= 85 ? "반짝반짝" : clean >= 60 ? "괜찮아요" : clean >= 35 ? "먼지가 보여요" : "치울 때가 됐어요";
  return (
    <div className="chips">
      <span className="chip" title={home.dirt.length ? `${word}, 먼지 ${home.dirt.length}개` : word}>
        <span className="tnum">청결 {clean}%</span>
        <span className="chip-meter" role="meter" aria-valuenow={clean} aria-valuemin={0} aria-valuemax={100} aria-label="청결도">
          <span className={clean < 60 ? "is-low" : ""} style={{ width: `${Math.max(4, clean)}%` }} />
        </span>
      </span>
      {owner && home.coins !== undefined && (
        <button type="button" className="chip is-feather focus-ring" onClick={onLedger} aria-label={`꽃잎 ${home.coins}개, 내역 보기`}>
          <Petals n={home.coins} />
        </button>
      )}
      {owner && home.stars !== undefined && starsOn && (
        <button type="button" className="chip focus-ring" onClick={onStars} aria-label={`별 ${home.stars}개, 별 보기`}>
          <StarCount n={home.stars} />
        </button>
      )}
      {owner && happy !== undefined && (
        <span className="chip" title="내 캐릭터 행복도">
          <Icon name="happy" className="size-4" />
          {/* 폰·패드는 꽃잎·별 칩처럼 아이콘과 수만(네 칩이 한 줄에 들게), 넓은 화면은 '행복도' 글자도 */}
          <span className="tnum">
            <span className="sr-only">내 캐릭터 행복도 </span>
            <span className="hidden lg:inline" aria-hidden>
              행복도{" "}
            </span>
            {happy}
          </span>
        </span>
      )}
      {home.anniversary && (
        <span className="chip">
          <Icon name="party" className="size-4" />
          오늘은 {home.anniversary}
        </span>
      )}
      {owner && onPeddler && home.peddler && (
        <button type="button" className="chip focus-ring" onClick={onPeddler}>
          <Icon name={home.peddler.sky === "snow" ? "snow" : "umbrella"} className="size-4" />
          {home.peddler.firstSnow ? "첫눈! " : ""}장수가 왔어요
        </button>
      )}
    </div>
  );
}

export type Task = { key: string; icon: string; text: string; action?: { label: string; run: () => void } };

/** 하루의 때: 할 일 카드의 제목('오늘 저녁')에 쓴다 */
export function partOfDay(now: Date) {
  const h = now.getHours();
  return h < 5 ? "밤" : h < 11 ? "아침" : h < 17 ? "낮" : h < 22 ? "저녁" : "밤";
}

/** 할 일 한 줄(아이콘, 말, 단추) */
function TaskRow({ t }: { t: Task }) {
  return (
    <li className="task">
      <span className="task-icon" aria-hidden>
        <Icon name={t.icon} className="size-[18px]" />
      </span>
      <span className="task-text">{t.text}</span>
      {t.action && (
        <button type="button" onClick={t.action.run} className="btn btn-approve task-go">
          {t.action.label}
        </button>
      )}
    </li>
  );
}

/**
 * 오늘 할 일 카드. 폰은 접어서 한 줄(첫 할 일과 그 단추, 카드를 누르면 '오늘' 시트), 패드·넓은 화면은 펼쳐서 몇 줄.
 * 혼자인 블라썸은 초대, 처음 두 주는 '처음 할 것'이 먼저 온다(어느 것을 보일지는 부르는 쪽이 lead 로 준다).
 */
export function TodayCard({ tasks, when, open, lead, onAll, onNeighbors }: { tasks: Task[]; when: string; open: boolean; lead?: ReactNode; onAll: () => void; onNeighbors: () => void }) {
  if (lead) return <section className={`today float-card${open ? " is-open" : ""}`}>{lead}</section>;
  if (!tasks.length)
    return (
      <section className={`today float-card${open ? " is-open" : ""}`} aria-label={`오늘 ${when}`}>
        <div className="today-head">
          <span className="task-icon" aria-hidden>
            <Icon name="sparkle" className="size-[18px]" />
          </span>
          <p className="today-line">다 돌봤어요. 이웃 블라썸에 놀러 가 볼까요?</p>
          <button type="button" className="btn btn-raised task-go" onClick={onNeighbors}>
            이웃 보기
          </button>
        </div>
      </section>
    );
  if (!open) {
    const t = tasks[0];
    return (
      <section className="today float-card" aria-label={`오늘 ${when} 할 일`}>
        <div className="today-head">
          <span className="task-icon" aria-hidden>
            <Icon name={t.icon} className="size-[18px]" />
          </span>
          <button type="button" className="today-open focus-ring" onClick={onAll}>
            <span className="today-kicker tnum">{tasks.length > 1 ? `오늘 ${when} 할 일 ${tasks.length}개 중 하나` : `오늘 ${when} 할 일`}</span>
            <span className="today-line">{t.text}</span>
          </button>
          {t.action && (
            <button type="button" onClick={t.action.run} className="btn btn-approve task-go">
              {t.action.label}
            </button>
          )}
        </div>
      </section>
    );
  }
  const shown = tasks.slice(0, 3);
  return (
    <section className="today float-card is-open" aria-labelledby="today-title">
      <h2 id="today-title" className="today-title">
        오늘 {when}
        <span className="tnum today-count">{tasks.length}</span>
      </h2>
      <ul className="today-list">
        {shown.map((t) => (
          <TaskRow key={t.key} t={t} />
        ))}
      </ul>
      {tasks.length > shown.length && (
        <button type="button" className="today-more focus-ring" onClick={onAll}>
          {tasks.length - shown.length}개 더 보기
        </button>
      )}
    </section>
  );
}

/** 접힌 카드의 첫머리: 혼자인 블라썸은 함께 살 사람 부르기(누르면 '오늘' 시트의 초대 카드) */
export function InviteLead({ home, onOpen }: { home: HomeView; onOpen: () => void }) {
  const { share } = useInviteShare(home);
  return (
    <div className="today-head">
      <span className="task-icon" aria-hidden>
        <Icon name="invite" className="size-[18px]" />
      </span>
      <button type="button" className="today-open focus-ring" onClick={onOpen}>
        <span className="today-kicker">아직 혼자 살아요</span>
        <span className="today-line">함께 살 사람을 불러요</span>
      </button>
      {home.invite && (
        <button type="button" className="btn btn-approve task-go" onClick={() => void share()}>
          초대하기
        </button>
      )}
    </div>
  );
}

/** 접힌 카드의 첫머리: 처음 두 주의 다음 한 걸음(할 일이 없을 때). 누르면 '오늘' 시트에 넷이 다 있다. */
export function FirstLead({ step, onOpen, onGo }: { step: NonNullable<ReturnType<typeof nextFirst>>; onOpen: () => void; onGo: () => void }) {
  return (
    <div className="today-head">
      <span className="task-icon" aria-hidden>
        <Icon name="sparkle" className="size-[18px]" />
      </span>
      <button type="button" className="today-open focus-ring" onClick={onOpen}>
        <span className="today-kicker tnum">
          처음 할 것 {step.done}/{step.total}
        </span>
        <span className="today-line">{step.text}</span>
      </button>
      <button type="button" className="btn btn-approve task-go" onClick={onGo}>
        {step.go}
      </button>
    </div>
  );
}

/** 넓은 화면 오른쪽 칸 맨 위: 상대가 지금 어디 있는지와 부르는 단추 */
export function PersonCard({ partner, online, lastSeen, onPoke, onCall, onInvite }: { partner?: Member; online: boolean; lastSeen?: number; onPoke: () => void; onCall: () => void; onInvite: () => void }) {
  if (!partner)
    return (
      <section className="person float-card">
        <p className="person-line">함께 살 사람을 기다려요</p>
        <p className="person-sub">초대를 보내면 상대가 이 블라썸에 들어와요.</p>
        <button type="button" className="btn btn-approve mt-3 h-11 w-full" onClick={onInvite}>
          <Icon name="share" className="size-[18px]" />
          초대 보내기
        </button>
      </section>
    );
  return (
    <section className="person float-card">
      <div className="flex items-center gap-3">
        <Face member={partner} size={44} online={online} />
        <div className="min-w-0">
          <p className="person-line">{online ? `${josa(partner.name, "이", "가")} 방에 있어요` : `${partner.name}님은 나가 있어요`}</p>
          <p className="person-sub">{online ? "지금 둘 다 들어와 있어요" : lastSeen ? lastSeenLine(false, lastSeen) : "콕 찌르면 알림이 가요"}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-approve h-11" onClick={onPoke}>
          <Icon name="poke" className="size-[18px]" />
          콕 찌르기
        </button>
        <button type="button" className="btn btn-raised h-11" onClick={onCall} aria-disabled={!online} aria-label={online ? `${partner.name}님과 통화하기` : `통화: ${partner.name}님이 나가 있어요`}>
          <Icon name="phone" className="size-[18px]" />
          통화
        </button>
      </div>
    </section>
  );
}

/** '오늘' 시트: 초대, 처음 할 것, 오늘 할 일 전부 */
export function TodaySheet({ home, me, tasks, when, solo, onInvite, onShop, onDiary, onNeighbors, onClose }: { home: HomeView; me: Me; tasks: Task[]; when: string; solo: boolean; onInvite: () => void; onShop: () => void; onDiary: () => void; onNeighbors: () => void; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={`오늘 ${when}`}>
      <div className="space-y-6">
        {solo && <InviteCard home={home} me={me} />}
        <FirstWeek home={home} onInvite={onInvite} onShop={onShop} onDiary={onDiary} onNeighbors={onNeighbors} />
        <section id="care" aria-labelledby="care-title">
          <h2 id="care-title" className="mb-2 text-title font-semibold">
            오늘 돌볼 것{tasks.length > 0 && <span className="tnum ml-1.5 font-normal text-dim">{tasks.length}</span>}
          </h2>
          {tasks.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl bg-glass px-4 py-3">
              <p className="min-w-0 flex-1 text-body text-dim">다 돌봤어요. 이웃 블라썸에 놀러 가 볼까요?</p>
              <button type="button" className="btn btn-pill h-11 shrink-0 px-3.5 text-ui" onClick={onNeighbors}>
                이웃 보기
              </button>
            </div>
          ) : (
            <ul className="today-list is-sheet overflow-hidden rounded-xl bg-glass">
              {tasks.map((t) => (
                <TaskRow key={t.key} t={t} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </Sheet>
  );
}

/** '우리 블라썸' 시트(머리 줄의 이름을 누르면): 한 줄 소개, 날씨, 예쁨·방 넓히기·기념일, 오늘 놀러 온 이웃 */
export function NestSheet({ home, visitors, onGrow, onMeals, onClose }: { home: HomeView; visitors: ReactNode; onGrow: () => void; onMeals: () => void; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={home.name} label="우리 블라썸">
      <div className="space-y-6">
        {(home.intro || home.weather) && (
          <div className="space-y-1.5">
            {home.intro && <p className="text-body text-ink">{home.intro}</p>}
            {home.weather && (
              <p className="tnum flex items-center gap-1.5 text-ui text-dim">
                <Icon name="weather" className="size-4" />
                {home.weather.place} {home.weather.temp}° {SKY_NAME[home.weather.sky]}
              </p>
            )}
          </div>
        )}
        <NestPanel home={home} onGrow={onGrow} onMeals={onMeals} />
        {visitors}
      </div>
    </Sheet>
  );
}
