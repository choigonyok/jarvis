// 냉장고 시트: 냉장고를 누르면 내 사람이 그 앞까지 가서 문을 열고(시트가 떠 있는 동안 그 냉장고 문이 열려 있다) 안에 든 음식을
// 하나하나 보여 준다 - 남은 끼니(무슨 끼니였나)와 꽃잎으로 산 도시락, 언제 넣었나(shared/meals.ts 의 Food). 음식마다 '내 접시에'·
// '○○ 접시에'로 식탁의 빈 접시에 차리고(worker/more.ts 의 /meals/serve), 차린 음식은 식탁 위 밥그릇을 눌러 먹는다. 아래에서
// 도시락을 산다. 수납 가구 시트(sheets.tsx 의 BoxSheet)와 같은 칸 눈금과 카드다. 방에 냉장고가 여럿이면 칸을 합해 함께 쓴다.

import { useState } from "react";
import type { HomeView } from "../../shared/api";
import { itemDef } from "../../shared/catalog";
import { careWord, MEALS } from "../../shared/goods";
import { foodName, foodOf, plateName, type Food, type Meal } from "../../shared/meals";
import { josa } from "../lib/josa";
import { todayKey } from "../lib/time";
import { Icon, Petals } from "../ui/icons";
import { Sheet } from "../ui/sheet";
import { carePlace, nextMealText, plateOf } from "./care";
import { Slots } from "./sheets";

const DAY = 86_400_000;

/** 남은 끼니의 반찬 두 가지(끼니마다 색이 다르다: 아침 달걀말이, 점심 당근, 저녁 불고기) */
const SIDES: Record<Meal, [string, string]> = { 0: ["#F2C14E", "#7FB069"], 1: ["#E07B5A", "#7FB069"], 2: ["#A86B45", "#E07B5A"] };

/**
 * 음식 그림: 남은 끼니는 랩을 낮게 씌운 접시(식탁의 접시처럼 밥공기와 반찬 둘), 도시락은 뚜껑을 덮고 띠를 두른 도시락(냉장고 위
 * 돌봄 아이콘과 같은 그림).
 */
export function FoodArt({ food, className }: { food: Pick<Food, "kind" | "meal">; className?: string }) {
  if (food.kind === "box")
    return (
      <svg viewBox="-15 -12 30 22" className={className} aria-hidden>
        <ellipse cx={0} cy={8.6} rx={12.5} ry={1.4} fill="rgba(60,40,20,.14)" />
        <rect x={-11} y={-3.4} width={22} height={11.4} rx={2.6} fill="#FBE3C0" stroke="#C98A4B" strokeWidth={0.8} />
        <rect x={-12} y={-8.2} width={24} height={5.8} rx={2.2} fill="#E58A6B" stroke="#B65E43" strokeWidth={0.8} />
        <path d="M -2.4 -8.2 V 8" stroke="#F6D3A8" strokeWidth={2} />
        <path d="M -8.6 -6.6 H -4.4" stroke="#F2A98F" strokeWidth={0.9} strokeLinecap="round" />
      </svg>
    );
  const [a, b] = SIDES[food.meal ?? 0];
  return (
    <svg viewBox="-15 -12 30 22" className={className} aria-hidden>
      <ellipse cx={0} cy={8.8} rx={13} ry={1.3} fill="rgba(60,40,20,.12)" />
      <ellipse cx={0} cy={5.6} rx={13.4} ry={4.4} fill="#FFFFFF" stroke="#C9C6BE" strokeWidth={0.7} />
      {/* 반찬 둘: 작은 종지에 */}
      <ellipse cx={-8.4} cy={5.8} rx={3.1} ry={1.4} fill="#F4EFE6" stroke="#C9C6BE" strokeWidth={0.5} />
      <ellipse cx={-8.4} cy={5.4} rx={2} ry={0.9} fill={b} />
      <ellipse cx={8.4} cy={5.8} rx={3.1} ry={1.4} fill="#F4EFE6" stroke="#C9C6BE" strokeWidth={0.5} />
      <ellipse cx={8.4} cy={5.4} rx={2} ry={0.9} fill={a} />
      {/* 밥공기: 푸른 띠를 두른 하얀 공기에 소복한 밥 */}
      <path d="M -5.8 1.6 C -5.6 5.6 -3 7 0 7 C 3 7 5.6 5.6 5.8 1.6 Z" fill="#EEF2F5" stroke="#9FB2C2" strokeWidth={0.6} strokeLinejoin="round" />
      <path d="M -5.3 3.6 C -3.6 4.6 3.6 4.6 5.3 3.6" fill="none" stroke="#7E9DBA" strokeWidth={0.7} />
      <path d="M -5.6 1.7 C -4.4 -1.6 4.4 -1.6 5.6 1.7 Z" fill="#FFFFFF" stroke="#DCD5C8" strokeWidth={0.5} strokeLinejoin="round" />
      {/* 랩: 접시를 덮은 낮은 막과 빛 한 줄 */}
      <path d="M -13.6 5.4 C -13 -1.4 -7 -3.6 0 -3.6 C 7 -3.6 13 -1.4 13.6 5.4" fill="rgba(214,234,246,.26)" stroke="rgba(126,164,192,.75)" strokeWidth={0.6} />
      <path d="M -10.4 1.4 C -9.2 -1 -6.6 -2.2 -3.6 -2.5" fill="none" stroke="#FFFFFF" strokeWidth={1} strokeLinecap="round" opacity={0.85} />
    </svg>
  );
}

/** 넣은 날을 말로: 남은 끼니는 '오늘 들어왔어요', 도시락은 '어제 샀어요'·'12월 1일에 샀어요'(언제 샀는지 모르면 '전에 샀어요') */
export function foodWhen(f: Food, now = Date.now()) {
  const verb = f.kind === "box" ? "샀어요" : "들어왔어요";
  if (!f.at) return `전에 ${verb}`;
  if (todayKey(f.at) === todayKey(now)) return `오늘 ${verb}`;
  if (todayKey(f.at) === todayKey(now - DAY)) return `어제 ${verb}`;
  return `${new Date(f.at).toLocaleDateString("ko-KR", { month: "long", day: "numeric", timeZone: "Asia/Seoul" })}에 ${verb}`;
}

export function FridgeSheet({
  home,
  fridgeId,
  meId,
  onServe,
  onBuy,
  onArrange,
  onClose,
}: {
  home: HomeView;
  fridgeId: string;
  meId: string;
  /** 이 음식을 그 사람의 빈 접시에 차린다(식탁으로). 되면 true */
  onServe: (personId: string, food: Food) => Promise<boolean>;
  onBuy: () => Promise<unknown>;
  onArrange: (itemId: string) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const fridge = home.items.find((i) => i.id === fridgeId && i.place === "room");
  if (!fridge) return null;
  const def = itemDef(fridge.key)!;
  const food = home.food ?? [];
  const cap = home.fridge ?? 0;
  const fridges = home.items.filter((i) => i.place === "room" && foodOf(i.key) > 0).length;
  const left = Math.max(0, cap - food.length);
  const now = Date.now();
  const me = home.members.find((m) => m.id === meId);
  const partner = home.members.find((m) => m.id !== meId);
  const table = carePlace(home, "feed");
  const mine = plateOf(home, meId, now);
  const theirs = partner ? plateOf(home, partner.id, now) : undefined;
  // 차릴 접시: 비어 있는 접시(내 것 먼저). 내 접시가 비었으면 '내 접시에'가 지금 누를 것(등불색)이다.
  const targets = table
    ? [
        ...(!mine ? [{ id: meId, label: "내 접시에", whose: "내", now: true }] : []),
        ...(partner && !theirs ? [{ id: partner.id, label: `${partner.name} 접시에`, whose: partner.name, now: Boolean(mine) }] : []),
      ]
    : [];
  const how = [me && `나는 ${careWord("full", me.full)}`, partner && `${josa(partner.name, "은", "는")} ${careWord("full", partner.full)}`].filter(Boolean).join(", ");
  // 식탁의 접시: 무엇이 올라 있나(다 찼으면 먼저 먹으라고)
  const onTable = [mine && `내 접시에 ${josa(plateName(mine), "이", "가")}`, theirs && partner && `${partner.name} 접시에 ${josa(plateName(theirs), "이", "가")}`].filter(Boolean);
  const tableLine = !table
    ? "방에 식탁이 있어야 접시에 차려요."
    : onTable.length
      ? `${onTable.join(", ")} 있어요.${targets.length ? "" : " 식탁 위 밥그릇을 눌러 먼저 먹어요."}`
      : "음식을 고르면 식탁의 빈 접시에 차려요.";
  const coins = home.coins ?? 0;
  const full = food.length + MEALS.count > cap;
  const short = coins < MEALS.price;
  const next = nextMealText(home.mealTimes, now);

  async function serve(personId: string, f: Food) {
    setBusy(true);
    try {
      await onServe(personId, f);
    } finally {
      setBusy(false);
    }
  }
  async function buy() {
    setBusy(true);
    try {
      await onBuy();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={fridges > 1 ? "냉장고" : def.name}>
      <div className="mb-3 flex items-center gap-3">
        <Slots used={food.length} holds={cap} />
        <p className="text-ui text-dim">{left > 0 ? `${cap}칸 중 ${left}칸이 비어 있어요.` : `${cap}칸이 다 찼어요.`}</p>
      </div>
      {fridges > 1 && <p className="-mt-1.5 mb-3 text-aside text-dim">방의 냉장고 {fridges}대를 함께 써요.</p>}
      {food.length > 0 && (
        <p className="mb-3 text-ui">
          {how}. <span className="text-dim">{tableLine}</span>
        </p>
      )}
      {food.length === 0 ? (
        <div className="rounded-xl bg-glass px-4 py-6 text-center">
          <p className="text-body text-dim">냉장고가 비어 있어요.</p>
          {next && <p className="mt-1 text-aside text-dim">다음 끼니는 {next}에 차려져요.</p>}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" aria-label="냉장고의 음식">
          {food.map((f, k) => {
            const name = foodName(f);
            return (
              <li key={`${f.kind}-${f.meal ?? ""}-${f.at}-${k}`} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
                <FoodArt food={f} className="h-14 w-20" />
                <p className="mt-1 text-body leading-tight font-semibold">{name}</p>
                <p className="text-meta text-dim">{foodWhen(f, now)}</p>
                {targets.map((e, i) => (
                  <button
                    key={e.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void serve(e.id, f)}
                    aria-label={`${josa(name, "을", "를")} ${e.whose} 접시에 차리기`}
                    className={`btn ${e.now ? "btn-approve" : "btn-pill"} ${i ? "mt-1.5" : "mt-2"} h-11 w-full text-ui`}
                  >
                    {e.label}
                  </button>
                ))}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-aside text-dim">
        끼니나 차린 음식을 한 시간 안에 먹지 않으면 여기로 들어와요. 칸이 다 차 있으면 그 밥은 상해요.
      </p>
      <div className="mt-4 flex min-h-[60px] items-center gap-3 rounded-xl bg-glass px-4 py-2.5">
        <FoodArt food={{ kind: "box" }} className="h-8 w-11 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-body">{MEALS.name} 사기</span>
          <span className="block text-aside text-dim">{full ? "냉장고가 꽉 찼어요" : short ? `꽃잎이 ${MEALS.price - coins}개 모자라요` : "꽃잎으로 하나씩 사서 넣어요"}</span>
        </span>
        <button type="button" onClick={() => void buy()} disabled={busy || full || short} aria-label={`${MEALS.name} 사기, 꽃잎 ${MEALS.price}개`} className="btn btn-pill h-11 shrink-0 px-3.5 text-ui">
          <Petals n={MEALS.price} />
        </button>
      </div>
      <button type="button" className="btn btn-pill mt-3 h-12 w-full" onClick={() => onArrange(fridge.id)}>
        <Icon name="decorate" className="size-[18px]" />
        {josa(def.name, "을", "를")} 옮기기
      </button>
    </Sheet>
  );
}
