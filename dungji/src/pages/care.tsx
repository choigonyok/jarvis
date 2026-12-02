// 둘의 캐릭터 돌보기의 작은 화면 조각: 세 수치(배부름·깨끗함·즐거움)의 칸 눈금, 돌보는 가구, 어디서 돌보는지 알리는 말.
// 돌봄은 단추가 아니라 방의 가구 위에 뜨는 아이콘으로 한다 - 식탁 위 밥그릇(차려진 내 끼니), 냉장고 위 도시락(냉장고의
// 음식), 욕조 위 거품(src/room/Room.tsx 의 돌봄 아이콘). 아이콘은 그 돌봄이 필요한 사람이 있을 때만 뜨고, 누르면 내 사람이
// 그 가구 앞까지 걸어가서 돌본다. 즐거움은 방의 TV·음악을 켜 두는 동안 오르고(shared/goods.ts 의 FUN), 너무 오래 켜 두어
// 내릴 차례가 되면 그 물건 위에 끄기 아이콘이 뜬다.

import type { HomeView, ItemView, Member, PlateView } from "../../shared/api";
import { itemDef } from "../../shared/catalog";
import { careNeeds, careWord, funOf, funTrend, funWord, MUSIC_KEYS, TV_KEYS, type CareAct } from "../../shared/goods";
import { isOn } from "../../shared/toggles";
import { foodOf, MEAL_NAMES, mealClock, nextMeal, plateName, type MealTimes } from "../../shared/meals";
import { josa } from "../lib/josa";

/**
 * 돌봄 아이콘의 일: 두 돌봄에 냉장고에서 꺼내 먹기(fridge)와 너무 오래 켜 둔 TV·음악 끄기(off)를 더한다. feed 는 식탁에 차려진
 * 내 접시를 먹는다.
 */
export type CarePinAct = CareAct | "fridge" | "off";
export interface CarePin {
  item: string;
  act: CarePinAct;
  label: string;
}

/** 돌봄마다 그 일을 하는 가구(앞의 것부터 방에 있는 것 위에 아이콘이 뜬다)와 말에 쓰는 이름 */
export const CARE_PLACES: Record<CareAct, { keys: string[]; place: string }> = {
  feed: { keys: ["table_dining", "table_round", "table_floor"], place: "식탁" },
  wash: { keys: ["bathtub"], place: "욕조" },
};
/** 아이콘의 이름: 그 위의 그림 */
const CARE_MARK: Record<CareAct, string> = { feed: "밥그릇", wash: "거품" };

/** 방에 놓인 냉장고(없으면 null) */
export const fridgePlace = (home: Pick<HomeView, "items">): ItemView | null => home.items.find((i) => i.place === "room" && foodOf(i.key) > 0) ?? null;

/** 지금 식탁에 남은 접시(치울 때가 지난 것은 뺀다), 사람마다 하나 */
export const platesOn = (home: Pick<HomeView, "plates">, now = Date.now()): PlateView[] => (Array.isArray(home.plates) ? home.plates.filter((p) => now < p.until) : []);

/** 그 사람의 접시(없으면 undefined) */
export const plateOf = (home: Pick<HomeView, "plates">, who: string, now = Date.now()) => platesOn(home, now).find((p) => p.who === who);

/**
 * 식탁 위 밥그릇을 누르면 먹을 접시: 내 접시가 먼저, 없으면 상대 접시(상대에게 먹인다). 접시에 음식이 있으면 배가 불러도 늘
 * 먹을 수 있다.
 */
export const plateToEat = (home: Pick<HomeView, "plates">, meId: string, now = Date.now()) => plateOf(home, meId, now) ?? platesOn(home, now)[0];

/** 냉장고에서 꺼내 먹일 사람: 배고픈데 식탁에 자기 접시가 없는 사람(급한 차례) */
export const fridgeNeedy = (home: Pick<HomeView, "members" | "plates">, now = Date.now()) => {
  const on = platesOn(home, now);
  return careNeedy(home.members, "feed").filter((m) => !on.some((p) => p.who === m.id));
};

/** 다음 끼니 한 줄: '점심 오후 12시 30분' */
export function nextMealText(times: MealTimes | undefined, now = Date.now()) {
  if (!times) return null;
  const n = nextMeal(times, now);
  return `${MEAL_NAMES[n.meal]} ${mealClock(times[n.meal])}`;
}

/**
 * 방에 띄울 돌봄 아이콘들: 식탁 위 밥그릇(접시에 음식이 있으면 늘 - 내 접시면 먹기, 상대 접시뿐이면 상대에게 먹이기), 냉장고 위
 * 도시락(냉장고에 음식이 있고 접시 없이 배고픈 사람이 있을 때), 욕조 위 거품(씻을 사람이 있을 때).
 */
export function carePinsOf(home: HomeView, meId: string, now = Date.now()): CarePin[] {
  const pins: CarePin[] = [];
  const table = carePlace(home, "feed");
  const plate = plateToEat(home, meId, now);
  if (table && plate) {
    const name = plateName(plate);
    const who = home.members.find((m) => m.id === plate.who);
    pins.push({ item: table.id, act: "feed", label: plate.who === meId ? `식탁 위 밥그릇: ${name} 먹기` : `식탁 위 밥그릇: ${who?.name ?? "상대"}에게 ${name} 먹이기` });
  }
  const fridge = fridgePlace(home);
  const hungry = fridgeNeedy(home, now);
  if (fridge && (home.meals ?? 0) > 0 && hungry.length) pins.push({ item: fridge.id, act: "fridge", label: careLabel("feed", hungry, meId, "냉장고 위 도시락") });
  const dirty = careNeedy(home.members, "wash");
  const tub = dirty.length ? carePlace(home, "wash") : null;
  if (tub) pins.push({ item: tub.id, act: "wash", label: careLabel("wash", dirty, meId) });
  pins.push(...offPinsOf(home, now));
  return pins;
}

/**
 * 끄기 아이콘: TV·음악이 즐거움을 내릴 차례(shared/goods.ts 의 funTrend 가 down - TV 3시간, 음악 30분이 지나 더 켜 두면 내리기만
 * 한다)면 켜져 있는 그 종류의 물건마다. 같은 종류가 하나라도 켜져 있으면 계속 세니 모두에 뜬다.
 */
export function offPinsOf(home: Pick<HomeView, "items" | "fun">, now = Date.now()): CarePin[] {
  const trend = funTrend(home.fun, now);
  const pins: CarePin[] = [];
  for (const i of home.items) {
    const kind = i.place === "room" ? funOf(i.key) : null;
    if (!kind || trend[kind] !== "down" || !isOn(i.key, i.on, false)) continue;
    const why = kind === "tv" ? "TV를 너무 오래 봤어요" : "음악을 너무 오래 들었어요";
    pins.push({ item: i.id, act: "off", label: `${itemDef(i.key)?.name ?? "켜 둔 물건"} 끄기: ${why}` });
  }
  return pins;
}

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
  const stat = act === "feed" ? "full" : "clean";
  const need = act === "feed" ? "hungry" : "dirty";
  return members.filter((m) => careNeeds(m)[need]).sort((a, b) => a[stat] - b[stat]);
}

/** 아이콘의 화면 읽기 이름: 나만이면 '밥 먹기', 상대만이면 '바다에게 밥 차려 주기', 둘이면 '둘이 밥 먹기'. where 는 '식탁 위 밥그릇' 자리 */
export function careLabel(act: CareAct, needy: Member[], meId: string, where?: string) {
  const mine = needy.some((m) => m.id === meId);
  const other = needy.find((m) => m.id !== meId);
  const verb: Record<CareAct, [string, (n: string) => string, string]> = {
    feed: ["밥 먹기", (n) => `${n}에게 밥 차려 주기`, "둘이 밥 먹기"],
    wash: ["씻기", (n) => `${n} 씻겨 주기`, "둘이 씻기"],
  };
  const [self, them, both] = verb[act];
  const what = mine && other ? both : mine ? self : other ? them(other.name) : self;
  return `${where ?? `${CARE_PLACES[act].place} 위 ${CARE_MARK[act]}`}: ${what}`;
}

/**
 * 사람 판의 안내: 지금 필요한 돌봄마다 어디를 누르면 되는지(그 가구가 없으면 있어야 한다고). 밥은 식탁에 그 사람 접시가 있으면
 * 식탁 위 밥그릇, 없으면 냉장고(비었으면 다음 끼니를 기다리거나 도시락을 산다). 즐거움은 TV·음악을 너무 오래 켜 두었으면 끄라고,
 * 모자라면 켜라고(방에 없으면 들이라고).
 */
export function CareHint({ who, home, meId }: { who: Pick<Member, "id" | "full" | "clean" | "mood">; home: Pick<HomeView, "items" | "plates" | "meals" | "mealTimes" | "fun">; meId: string }) {
  const n = careNeeds(who);
  const lines: string[] = [];
  for (const act of ["feed", "wash"] as const) {
    if (!n[act === "feed" ? "hungry" : "dirty"]) continue;
    const { place } = CARE_PLACES[act];
    if (act === "feed") {
      // 그 사람 접시에 음식이 있으면 밥그릇을 누른다(상대 접시면 상대에게 먹인다 - 내 접시가 비었을 때)
      const plate = plateOf(home, who.id);
      if (plate && carePlace(home, "feed")) lines.push(who.id === meId || !plateOf(home, meId) ? "식탁 위 밥그릇을 눌러요" : `식탁에 ${josa(plateName(plate), "이", "가")} 차려져 있어요`);
      else if (!fridgePlace(home)) lines.push("냉장고가 있어야 해요(상점 주방 칸)");
      else if ((home.meals ?? 0) > 0) lines.push("냉장고 위 도시락을 눌러요");
      else {
        const next = nextMealText(home.mealTimes);
        lines.push(next ? `냉장고가 비었어요. 다음 끼니는 ${next}` : "냉장고가 비었어요");
      }
      continue;
    }
    lines.push(carePlace(home, act) ? `${place} 위 ${CARE_MARK[act]}을 눌러요` : `${josa(place, "이", "가")} 있어야 해요(상점 가구 칸)`);
  }
  const trend = funTrend(home.fun, Date.now());
  if (trend.music === "down") lines.push("음악을 너무 오래 들었어요. 그 위 끄기 아이콘을 눌러요");
  if (trend.tv === "down") lines.push("TV를 너무 오래 봤어요. TV 위 끄기 아이콘을 눌러요");
  if (n.bored && !trend.tv && !trend.music) {
    const has = (keys: string[]) => home.items.some((i) => i.place === "room" && keys.includes(i.key));
    lines.push(has(TV_KEYS) || has(MUSIC_KEYS) ? "TV나 음악을 켜 주세요" : "TV나 레코드 플레이어가 있어야 해요(상점)");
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

/** 돌봄 눈금: 깨끗함은 행복도에서는 몸과 방 청결도의 평균이라, 여기의 씻기 눈금은 '몸'이라 부른다 */
const STATS = [
  { key: "full", label: "배부름" },
  { key: "clean", label: "몸" },
  { key: "mood", label: "즐거움" },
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

/** 세 수치: 줄마다 이름, 칸 눈금, 말(출출해요, 즐거움은 TV 보는 중·귀가 아파요처럼 지금 켜진 것을). fun 은 그 블라썸의 TV·음악이 켜진 때. */
export function CareMeters({ who, fun }: { who: Pick<Member, "name" | "full" | "clean" | "mood">; fun?: HomeView["fun"] }) {
  return (
    <ul className="care-meters">
      {STATS.map((s) => (
        <li key={s.key}>
          <span className="care-meter-name">{s.label}</span>
          <Pips v={who[s.key]} label={`${who.name}의 ${s.label}`} />
          <span className="care-meter-word">{s.key === "mood" ? funWord(who.mood, fun, Date.now()) : careWord(s.key, who[s.key])}</span>
        </li>
      ))}
    </ul>
  );
}

/** 냉장고 한 줄: 들어 있는 음식(남은 밥과 도시락)과 칸 */
export const mealLine = (home: HomeView) => ((home.meals ?? 0) > 0 ? `냉장고에 음식 ${home.meals}개${home.fridge ? `(${home.fridge}칸)` : ""}` : "냉장고가 비어 있어요");
