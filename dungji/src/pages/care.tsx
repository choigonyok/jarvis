// 둘의 캐릭터 돌보기의 작은 화면 조각: 세 수치(배부름·깨끗함·기분)의 칸 눈금, 돌보는 가구, 어디서 돌보는지 알리는 말.
// 돌봄은 단추가 아니라 방의 가구 위에 뜨는 아이콘으로 한다 - 식탁 위 밥그릇, 욕조 위 거품, 놀 거리(TV·악기) 위 공
// (src/room/Room.tsx 의 돌봄 아이콘). 아이콘은 그 돌봄이 필요한 사람이 있을 때만 뜨고, 누르면 필요한 사람을 다 돌본다.

import type { HomeView, ItemView, Member } from "../../shared/api";
import { careNeeds, careWord, MEALS, type CareAct } from "../../shared/goods";
import { josa } from "../lib/josa";

/** 돌봄마다 그 일을 하는 가구(앞의 것부터 방에 있는 것 위에 아이콘이 뜬다)와 말에 쓰는 이름 */
export const CARE_PLACES: Record<CareAct, { keys: string[]; place: string }> = {
  feed: { keys: ["table_dining", "table_round", "table_floor"], place: "식탁" },
  wash: { keys: ["bathtub"], place: "욕조" },
  play: { keys: ["tv_stand", "piano", "keyboard_synth", "guitar_stand", "easel", "punching_bag", "record_player"], place: "TV·악기" },
};
/** 아이콘의 이름: 그 위의 그림 */
const CARE_MARK: Record<CareAct, string> = { feed: "밥그릇", wash: "거품", play: "공" };

/** 이 돌봄을 하는 가구 중 방에 놓인 것(없으면 null) */
export function carePlace(home: Pick<HomeView, "items">, act: CareAct): ItemView | null {
  for (const key of CARE_PLACES[act].keys) {
    const it = home.items.find((i) => i.place === "room" && i.key === key);
    if (it) return it;
  }
  return null;
}

/** 이 돌봄이 필요한 사람들: 급한 사람부터(수치가 낮은 차례) */
export function careNeedy(members: Member[], act: CareAct): Member[] {
  const stat = act === "feed" ? "full" : act === "wash" ? "clean" : "mood";
  const need = act === "feed" ? "hungry" : act === "wash" ? "dirty" : "bored";
  return members.filter((m) => careNeeds(m)[need]).sort((a, b) => a[stat] - b[stat]);
}

/** 아이콘의 화면 읽기 이름: 나만이면 '밥 먹기', 상대만이면 '바다에게 밥 차려 주기', 둘이면 '둘이 밥 먹기' */
export function careLabel(act: CareAct, needy: Member[], meId: string) {
  const mine = needy.some((m) => m.id === meId);
  const other = needy.find((m) => m.id !== meId);
  const verb: Record<CareAct, [string, (n: string) => string, string]> = {
    feed: ["밥 먹기", (n) => `${n}에게 밥 차려 주기`, "둘이 밥 먹기"],
    wash: ["씻기", (n) => `${n} 씻겨 주기`, "둘이 씻기"],
    play: ["놀기", (n) => `${josa(n, "과", "와")} 놀아 주기`, "둘이 놀기"],
  };
  const [self, them, both] = verb[act];
  const what = mine && other ? both : mine ? self : other ? them(other.name) : self;
  return `${CARE_PLACES[act].place} 위 ${CARE_MARK[act]}: ${what}`;
}

/** 사람 판의 안내: 지금 필요한 돌봄마다 어디를 누르면 되는지(그 가구가 없으면 있어야 한다고) */
export function CareHint({ who, home }: { who: Pick<Member, "full" | "clean" | "mood">; home: Pick<HomeView, "items"> }) {
  const n = careNeeds(who);
  const lines: string[] = [];
  for (const act of ["feed", "wash", "play"] as const) {
    if (!n[act === "feed" ? "hungry" : act === "wash" ? "dirty" : "bored"]) continue;
    const { place } = CARE_PLACES[act];
    lines.push(carePlace(home, act) ? `${place} 위 ${CARE_MARK[act]}을 눌러요` : `${josa(place, "이", "가")} 있어야 해요(상점 가구 칸)`);
  }
  if (!lines.length) return null;
  return (
    <ul className="care-hint">
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

const STATS = [
  { key: "full", label: "배부름" },
  { key: "clean", label: "깨끗함" },
  { key: "mood", label: "기분" },
] as const;

/** 다섯 칸 눈금(수납 가구의 칸과 같은 모양): 20 마다 한 칸, 조금이라도 남았으면 한 칸은 칠한다 */
export function Pips({ v, label }: { v: number; label: string }) {
  const on = v <= 0 ? 0 : Math.max(1, Math.round(v / 20));
  return (
    <span className="care-pips" role="meter" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className={i < on ? "is-on" : undefined} />
      ))}
    </span>
  );
}

/** 세 수치: 줄마다 이름, 칸 눈금, 말(출출해요) */
export function CareMeters({ who }: { who: Pick<Member, "name" | "full" | "clean" | "mood"> }) {
  return (
    <ul className="care-meters">
      {STATS.map((s) => (
        <li key={s.key}>
          <span className="care-meter-name">{s.label}</span>
          <Pips v={who[s.key]} label={`${who.name}의 ${s.label}`} />
          <span className="care-meter-word">{careWord(s.key, who[s.key])}</span>
        </li>
      ))}
    </ul>
  );
}

/** 남은 도시락 한 줄: '도시락 3개 남았어요' 또는 '도시락이 없어요' */
export const mealLine = (home: HomeView) => ((home.meals ?? 0) > 0 ? `${MEALS.name} ${home.meals}개 남았어요` : `${MEALS.name}이 없어요`);
