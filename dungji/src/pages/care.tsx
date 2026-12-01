// 둘의 캐릭터 돌보기의 작은 화면 조각: 세 수치(배부름·깨끗함·기분)의 칸 눈금과 돌봄 단추. 사람을 누르면 뜨는 판
// (Home 의 ActorMenu)이 쓴다. 지금 해 줄 돌봄 하나만 등불색이다. 내 캐릭터면 '밥 먹기', 상대면 '밥 차려 주기'.

import type { HomeView, Member } from "../../shared/api";
import { careNeeds, careWord, MEALS, type CareAct } from "../../shared/goods";
import { Icon, Petals } from "../ui/icons";

/** 단추 이름: [나를 돌볼 때, 상대를 돌볼 때] */
export const CARE_ACTS: { act: CareAct; label: [string, string]; icon: string }[] = [
  { act: "feed", label: ["밥 먹기", "밥 차려 주기"], icon: "bowl" },
  { act: "wash", label: ["씻기", "씻겨 주기"], icon: "bath" },
  { act: "play", label: ["놀기", "놀아 주기"], icon: "ball" },
];

/** 지금 먼저 해 줄 돌봄(등불색 단추 하나): 배고픔, 꼬질꼬질, 심심함 차례. 없으면 null */
export function firstNeed(c: Pick<Member, "full" | "clean" | "mood">): CareAct | null {
  const n = careNeeds(c);
  return n.hungry ? "feed" : n.dirty ? "wash" : n.bored ? "play" : null;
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

/**
 * 돌봄 단추 셋: 지금 해 줄 것만 등불색. 할 때가 아닐 때 누르면 서버가 까닭을 말한다(아직 배불러요).
 * 도시락이 없으면 밥 단추 자리가 '도시락 사기'(몇 개 값)다.
 */
export function CareButtons({ who, self, home, onCare, onBuy }: { who: Member; self: boolean; home: HomeView; onCare: (act: CareAct) => void; onBuy: () => void }) {
  const need = firstNeed(who);
  const meals = home.meals ?? 0;
  return (
    <div className="mt-3 grid grid-cols-3 gap-1.5" role="group" aria-label={self ? "나 돌보기" : `${who.name} 돌보기`}>
      {CARE_ACTS.map((c) => {
        const buy = c.act === "feed" && meals === 0;
        return (
          <button
            key={c.act}
            type="button"
            className={`btn h-auto min-h-14 flex-col gap-0.5 px-1 py-2 text-ui ${need === c.act ? "btn-approve" : "btn-soft"}`}
            onClick={() => (buy ? onBuy() : onCare(c.act))}
          >
            <Icon name={c.icon} className="size-[18px]" />
            {buy ? `${MEALS.name} 사기` : c.label[self ? 0 : 1]}
            {c.act === "feed" && <span className="tnum text-aside font-normal">{buy ? <Petals n={MEALS.price} /> : `${meals}개 남음`}</span>}
          </button>
        );
      })}
    </div>
  );
}
