// 둘이 함께 살기까지: 혼자인 블라썸의 초대 카드, 처음 두 주의 '처음 할 것', 상대가 들어온 날의 축하.

import { useEffect, useId, useState } from "react";
import type { HomeView, Me } from "../../shared/api";
import { DEFAULT_LOOKS } from "../../shared/look";
import { Portrait } from "../life/portrait";
import { OUTSIDE } from "../lib/site";
import { useToast } from "../lib/toast";
import { Icon } from "../ui/icons";
import { Sheet } from "../ui/sheet";

/** 초대 링크·코드를 보내고 복사하기(초대 카드와 설정이 함께 쓴다) */
export function useInviteShare(home: HomeView) {
  const toast = useToast();
  const link = home.invite ? `${OUTSIDE}/signup?invite=${home.invite}` : "";
  async function share() {
    if (!home.invite) return;
    const text = `블라썸에서 같이 살아요. 초대 코드 ${home.invite}`;
    try {
      if (navigator.share) await navigator.share({ title: "블라썸 초대", text, url: link });
      else {
        await navigator.clipboard.writeText(`${text}\n${link}`);
        toast.show("초대 링크를 복사했어요");
      }
    } catch {
      // 공유 창을 닫았다
    }
  }
  async function copyCode() {
    if (!home.invite) return;
    try {
      await navigator.clipboard.writeText(home.invite);
      toast.show("초대 코드를 복사했어요");
    } catch {
      toast.show("복사하지 못했어요. 코드를 직접 적어 보내 주세요");
    }
  }
  return { link, share, copyCode };
}

/** 초대를 받은 사람이 어떻게 들어오는지 */
export function inviteHow(me: Me) {
  return me.via === "jarvis"
    ? "상대가 jarvis 의 블라썸 화면을 열면 바로 들어와요. jarvis 밖의 사람에게는 초대를 보내요."
    : "초대를 받은 사람이 네이버나 Google 계정으로 들어오면 이 블라썸에 함께 살아요.";
}

/** 혼자인 블라썸의 방 아래: 나와, 아직 비어 있는 상대의 자리, 초대 코드와 보내기 */
export function InviteCard({ home, me }: { home: HomeView; me: Me }) {
  const { share, copyCode } = useInviteShare(home);
  const title = useId();
  if (!home.invite) return null;
  const mine = home.members.find((m) => m.id === me.id)?.look ?? DEFAULT_LOOKS[0];
  // 비어 있는 자리는 내가 아닌 다른 캐릭터로(처음 둘은 곰과 토끼다)
  const other = DEFAULT_LOOKS.find((l) => l.char !== mine.char) ?? DEFAULT_LOOKS[1];
  return (
    <section id="invite-card" aria-labelledby={title} className="rounded-xl bg-glass px-4 pt-3 pb-4">
      <div className="flex items-end gap-1">
        <Portrait look={mine} className="h-20" />
        <Portrait look={other} ghost className="h-20" />
        <div className="min-w-0 flex-1 pb-1 pl-2">
          <h2 id={title} className="text-title font-semibold">
            함께 살 사람을 불러요
          </h2>
          <p className="mt-0.5 text-ui text-dim">{inviteHow(me)}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 rounded-lg bg-well py-1.5 pr-1.5 pl-3">
        <span className="shrink-0 text-ui text-dim">초대 코드</span>
        <span className="tnum min-w-0 flex-1 text-heading font-semibold tracking-[0.3em]" aria-label={`초대 코드 ${home.invite.split("").join(" ")}`}>
          {home.invite}
        </span>
        <button type="button" className="btn btn-pill h-11 shrink-0 px-3 text-ui" onClick={() => void copyCode()}>
          코드 복사
        </button>
      </div>
      <button type="button" className="btn btn-approve mt-2 h-12 w-full" onClick={() => void share()}>
        <Icon name="share" className="size-[18px]" />
        초대 보내기
      </button>
    </section>
  );
}

const hiddenKey = (homeId: string) => `dungji:firsts-hidden:${homeId}`;

function firstsHidden(homeId: string) {
  try {
    return localStorage.getItem(hiddenKey(homeId)) === "1";
  } catch {
    return false;
  }
}

/** '처음 할 것' 넷과 한 것. 상대를 불렀는지만 사람 수로 안다(나머지는 서버의 firsts). */
function firstSteps(home: HomeView) {
  const firsts = home.firsts;
  if (!firsts) return null;
  return [
    { key: "partner", done: home.members.length > 1, text: "함께 살 사람 부르기", go: "초대 보내기" },
    { key: "buy", done: firsts.bought, text: "상점에서 물건 하나 들이기", go: "상점 가기" },
    { key: "diary", done: firsts.diary, text: "첫 일기 쓰기", go: "쓰러 가기" },
    { key: "visit", done: firsts.visited, text: "이웃 블라썸에 놀러 가기", go: "이웃 보기" },
  ] as const;
}

/** 아직 하지 않은 '처음 할 것'의 다음 한 걸음(다 했거나 숨겼거나 두 주가 지났으면 null). 접힌 할 일 카드가 쓴다. */
export function nextFirst(home: HomeView) {
  const steps = firstSteps(home);
  if (!steps || firstsHidden(home.id)) return null;
  const step = steps.find((s) => !s.done);
  return step ? { key: step.key, text: step.text, go: step.go, done: steps.filter((s) => s.done).length, total: steps.length } : null;
}

/**
 * 처음 두 주의 '처음 할 것': 차례대로 하면 블라썸이 어떤 곳인지 다 지나간다. 다 하거나 숨기면 사라진다.
 * 무엇을 했는지는 서버가 알려 준다(firsts) - 상대를 불렀는지만 사람 수로 안다.
 */
export function FirstWeek({ home, onInvite, onShop, onDiary, onNeighbors }: { home: HomeView; onInvite: () => void; onShop: () => void; onDiary: () => void; onNeighbors: () => void }) {
  const title = useId();
  const [hidden, setHidden] = useState(() => firstsHidden(home.id));
  const listed = firstSteps(home);
  if (!listed || hidden) return null;
  const runs: Record<string, () => void> = { partner: onInvite, buy: onShop, diary: onDiary, visit: onNeighbors };
  const steps = listed.map((s) => ({ ...s, go: [s.go, runs[s.key]] as const }));
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  function hide() {
    try {
      localStorage.setItem(hiddenKey(home.id), "1");
    } catch {
      // 저장소를 못 쓰면 이번만 숨는다
    }
    setHidden(true);
  }
  return (
    <section aria-labelledby={title}>
      <div className="mb-2 flex items-center gap-2">
        <h2 id={title} className="min-w-0 flex-1 text-title font-semibold">
          처음 할 것 <span className="tnum font-normal text-dim">{done}/{steps.length}</span>
        </h2>
        <button type="button" className="focus-ring -mr-2 h-11 rounded-lg px-2.5 text-ui text-dim" onClick={hide}>
          숨기기
        </button>
      </div>
      <ol className="divide-y divide-edge-soft overflow-hidden rounded-xl bg-glass">
        {steps.map((s, i) => (
          <li key={s.key} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
            <span className={`tnum grid size-6 shrink-0 place-items-center rounded-full text-meta font-semibold ${s.done ? "bg-approve text-background" : "border border-edge text-dim"}`} aria-hidden>
              {s.done ? <Icon name="check" className="size-3.5" /> : i + 1}
            </span>
            <span className={`min-w-0 flex-1 text-body ${s.done ? "text-dim" : ""}`}>
              {s.text}
              {s.done && <span className="sr-only"> - 했어요</span>}
            </span>
            {!s.done && (
              <button type="button" className="btn btn-pill h-11 shrink-0 px-3.5 text-ui" onClick={s.go[1]}>
                {s.go[0]}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

const joinedKey = (homeId: string) => `dungji:joined:${homeId}`;

/** 둘이 함께 살기 시작한 지 이틀 안이고 이 기기에서 아직 축하하지 않았나 */
export function joinedToCelebrate(home: HomeView) {
  if (!home.owner || home.members.length < 2 || home.together < 1 || home.together > 2) return false;
  try {
    return localStorage.getItem(joinedKey(home.id)) !== "1";
  } catch {
    return false;
  }
}

/** 상대가 들어온 날(들어온 사람에게는 처음 들어온 날)의 축하: 둘이 나란히 통통 뛴다. 한 번만 뜬다. */
export function JoinedSheet({ home, me, onClose }: { home: HomeView; me: Me; onClose: () => void }) {
  const partner = home.members.find((m) => m.id !== me.id);
  const iMadeIt = home.members[0]?.id === me.id;
  const title = iMadeIt && partner ? `${partner.name}님이 들어왔어요` : `${home.name}에 왔어요`;
  const line = "오늘부터 둘이 함께 살아요";
  useEffect(() => {
    try {
      localStorage.setItem(joinedKey(home.id), "1");
    } catch {
      // 저장소를 못 쓰면 다음에 한 번 더 축하한다
    }
  }, [home.id]);
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={
        <button type="button" className="btn btn-approve h-12 w-full" onClick={onClose}>
          같이 둘러보기
        </button>
      }
    >
      <div className="flex items-end justify-center gap-3 pt-2 pb-1">
        {home.members.map((m) => (
          <Portrait key={m.id} look={m.look} hop className="h-28" />
        ))}
      </div>
      <p className="joined-line">{line}</p>
      <p className="mt-2 text-center text-body text-dim">방을 같이 꾸미고, 일기를 함께 쓰고, 둘 다 들어와 있으면 통화도 해요. 오늘의 방은 연대기에 남았어요.</p>
    </Sheet>
  );
}
