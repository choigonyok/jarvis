// 함께 키우는 동물 돌보기의 작은 화면 조각: 세 수치(배부름·깨끗함·기분)의 칸 눈금, 사료 줄, 돌봄 단추.
// 동물을 누르면 뜨는 판(Home 의 ActorMenu)과 '함께 키우는 동물' 시트가 같이 쓴다. 지금 해 줄 돌봄 하나만 등불색이다.

import type { HomeView, PetView } from "../../shared/api";
import { careWord, PET_FOOD, petNeeds, type PetCareAct } from "../../shared/goods";
import { Feathers, Icon } from "../ui/icons";

export const CARE_ACTS: { act: PetCareAct; label: string; icon: string }[] = [
  { act: "feed", label: "밥 주기", icon: "bowl" },
  { act: "wash", label: "씻기기", icon: "bath" },
  { act: "play", label: "놀아 주기", icon: "ball" },
];

/** 지금 먼저 해 줄 돌봄(등불색 단추 하나): 배고픔, 꼬질꼬질, 심심함 차례. 없으면 null */
export function firstNeed(p: Pick<PetView, "full" | "clean" | "mood">): PetCareAct | null {
  const n = petNeeds(p);
  return n.hungry ? "feed" : n.dirty ? "wash" : n.bored ? "play" : null;
}

const STATS = [
  { key: "full", label: "배부름" },
  { key: "clean", label: "깨끗함" },
  { key: "mood", label: "기분" },
] as const;

/** 다섯 칸 눈금(수납 가구의 칸과 같은 모양): 20 마다 한 칸, 조금이라도 남았으면 한 칸은 칠한다 */
function Pips({ v, label }: { v: number; label: string }) {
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
export function CareMeters({ pet }: { pet: PetView }) {
  return (
    <ul className="care-meters">
      {STATS.map((s) => (
        <li key={s.key}>
          <span className="care-meter-name">{s.label}</span>
          <Pips v={pet[s.key]} label={`${pet.name}의 ${s.label}`} />
          <span className="care-meter-word">{careWord(s.key, pet[s.key])}</span>
        </li>
      ))}
    </ul>
  );
}

/** 남은 사료 한 줄: '사료 3끼 남았어요' 또는 '사료가 없어요' */
export const foodLine = (home: HomeView) => ((home.petFood ?? 0) > 0 ? `사료 ${home.petFood}끼 남았어요` : "사료가 없어요");

/** 사료 줄: 남은 끼니와 한 봉지 사기(깃털). 한도까지 찼거나 깃털이 모자라면 단추가 그렇게 말한다. */
export function FoodRow({ home, onBuy }: { home: HomeView; onBuy: () => void }) {
  const food = home.petFood ?? 0;
  const full = food + PET_FOOD.meals > PET_FOOD.max;
  const short = (home.coins ?? 0) < PET_FOOD.price;
  return (
    <div className="flex min-h-14 items-center gap-3 rounded-xl bg-glass px-3 py-2">
      <Icon name="bowl" className="size-5 shrink-0 text-dim" />
      <p className="min-w-0 flex-1">
        <span className="block text-body font-semibold">{foodLine(home)}</span>
        <span className="block text-aside text-dim">밥 한 번에 한 끼씩 써요</span>
      </p>
      <button type="button" className={`btn h-11 shrink-0 gap-1.5 px-3 text-ui ${food === 0 ? "btn-approve" : "btn-pill"}`} disabled={full || short} onClick={onBuy}>
        {full ? (
          "가득 찼어요"
        ) : short ? (
          "깃털이 모자라요"
        ) : (
          <>
            {PET_FOOD.meals}끼 사기 <Feathers n={PET_FOOD.price} />
          </>
        )}
      </button>
    </div>
  );
}

/**
 * 돌봄 단추 셋: 지금 해 줄 것만 등불색. 할 때가 아닐 때 누르면 서버가 까닭을 말한다(아직 배불러요).
 * 사료가 없으면 밥 단추 자리가 '사료 사기'(한 봉지 값)다.
 */
export function CareButtons({ pet, home, onCare, onBuy }: { pet: PetView; home: HomeView; onCare: (act: PetCareAct) => void; onBuy: () => void }) {
  const need = firstNeed(pet);
  const food = home.petFood ?? 0;
  return (
    <div className="mt-3 grid grid-cols-3 gap-1.5" role="group" aria-label={`${pet.name} 돌보기`}>
      {CARE_ACTS.map((c) => {
        const buy = c.act === "feed" && food === 0;
        return (
          <button
            key={c.act}
            type="button"
            className={`btn h-auto min-h-14 flex-col gap-0.5 px-1 py-2 text-ui ${need === c.act ? "btn-approve" : "btn-soft"}`}
            onClick={() => (buy ? onBuy() : onCare(c.act))}
          >
            <Icon name={c.icon} className="size-[18px]" />
            {buy ? "사료 사기" : c.label}
            {c.act === "feed" && (
              <span className="tnum text-aside font-normal">{buy ? <Feathers n={PET_FOOD.price} /> : `${food}끼 남음`}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
