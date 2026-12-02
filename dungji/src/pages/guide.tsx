// 방 위 오른쪽 ⓘ 의 안내 시트: 꾹 눌러 꾸미기(길게 누를 수 없는 손을 위한 '지금 꾸미기' 단추)와 블라썸의 기본 규칙 - 끼니 시각,
// 냉장고(한 시간 뒤 들어오고 꽉 차면 상한다), 돌봄 수치, 행복도, 꽃잎, 잠, 옷과 물건의 칸, 꼭 있어야 하는 가구. 숫자는 규칙이
// 사는 곳(shared/*, src/life/brain.ts)에서 읽어 글과 규칙이 어긋나지 않는다.

import { useId } from "react";
import type { HomeView } from "../../shared/api";
import { allowance } from "../../shared/beauty";
import { ITEMS } from "../../shared/catalog";
import { ESSENTIALS } from "../../shared/essentials";
import { CARE_EMPTY_HOURS, FEED_BELOW, HAPPY_PETAL_HOUR, MEALS } from "../../shared/goods";
import { DEFAULT_MEALS, MEAL_NAMES, mealClock, PLATE_MS } from "../../shared/meals";
import { DIRT_EVERY, DIRT_MAX, REWARD } from "../../shared/rules";
import { SLEEP_FROM, SLEEP_TO } from "../life/brain";
import { josa } from "../lib/josa";
import { clockWord } from "../lib/time";
import { HoldHint } from "../room/hold";
import { Icon } from "../ui/icons";
import { Sheet } from "../ui/sheet";

const HOUR = 3_600_000;
const DAYS = ["", "하루", "이틀", "사흘", "나흘"];
/** 시간 길이를 말로: 24 → 하루, 72 → 사흘, 3 → 3시간 */
const span = (hours: number) => (hours % 24 === 0 && DAYS[hours / 24] ? DAYS[hours / 24] : hours === 1 ? "한 시간" : `${hours}시간`);
/** 한국 시각 h 시를 말로: 밤 11시, 아침 7시, 오전 10시 */
const hourWord = (h: number) => clockWord(Date.UTC(2026, 0, 1, h - 9));

/** 기본 규칙 한 줄: 아이콘, 이름, 풀어 쓴 말 */
export function guideRules(home: Pick<HomeView, "mealTimes">) {
  const times = home.mealTimes ?? DEFAULT_MEALS;
  const fridges = ITEMS.filter((i) => i.food).map((i) => `${i.name} ${i.food}칸`);
  const closets = ITEMS.filter((i) => i.hangs)
    .sort((a, b) => (b.hangs ?? 0) - (a.hangs ?? 0))
    .map((i) => `${i.name} ${i.hangs}벌`);
  const biggest = ITEMS.filter((i) => i.holds).sort((a, b) => (b.holds ?? 0) - (a.holds ?? 0))[0];
  const needed = ESSENTIALS.map((e) => e.name);
  return [
    {
      key: "meals",
      icon: "bowl",
      title: "하루 세 끼",
      body: `${MEAL_NAMES.map((n, i) => `${n} ${mealClock(times[i])}`).join(", ")}에 식탁에 한 사람 한 접시씩 밥이 차려져요. 접시에 음식이 있으면 식탁 위에 늘 밥그릇 아이콘이 떠서, 배가 불러도 눌러 먹어요. 끼니 시각은 설정에서 바꿔요.`,
    },
    {
      key: "fridge",
      icon: "fridge",
      title: "냉장고",
      body: `차린 지 ${span(PLATE_MS / HOUR)} 안에 먹지 않은 접시는 냉장고로 들어가요. 냉장고가 꽉 차 있으면 그 밥은 상해서 버려요. ${fridges.join(", ")}이고, 도시락은 꽃잎 ${MEALS.price}개에 하나씩 사서 넣어요. 냉장고를 누르면 든 음식을 보고 골라 빈 접시에 차려요(차린 음식도 ${span(PLATE_MS / HOUR)} 안에 안 먹으면 냉장고로 돌아가요).`,
    },
    {
      key: "care",
      icon: "heart",
      title: "배부름·깨끗함",
      body: `배부름은 ${span(CARE_EMPTY_HOURS.full)}면 다 비어요. 깨끗함은 씻지 않으면 ${span(CARE_EMPTY_HOURS.clean)}에 걸쳐 줄고, 방에 먼지가 쌓여도 내려가요. 접시가 비었는데 배부름이 ${FEED_BELOW} 아래면 냉장고 위 도시락으로 바로 꺼내 먹고, 씻을 때가 되면 욕조에서 씻어요. 그때가 되면 그 가구 위에 아이콘이 떠요.`,
    },
    {
      key: "fun",
      icon: "music",
      title: "즐거움",
      body: "아무것도 켜져 있지 않으면 한 시간에 반 칸씩 줄어요. TV를 켜 두면 30분마다 반 칸씩 오르지만 3시간을 넘기면 3시간 30분부터 30분마다 반 칸씩 내려가요(너무 많이 봐서). 음악(레코드 플레이어·레코드 선반·악기)을 켜 두면 10분마다 한 칸씩 오르지만 30분을 넘기면 40분부터 10분마다 한 칸씩 내려가요(귀가 아파서). 켜 둔 것은 둘 다에게 같아요.",
    },
    {
      key: "happy",
      icon: "happy",
      title: "행복도",
      body: `배부름·깨끗함·즐거움의 평균이에요. 깨끗함은 씻어도, 방을 치워도 올라요. 먼지는 ${span(DIRT_EVERY / HOUR)}마다 하나씩, ${DIRT_MAX}개까지 쌓여요.`,
    },
    {
      key: "petals",
      icon: "petal",
      title: "꽃잎",
      body: `매일 ${hourWord(HAPPY_PETAL_HOUR)}에 둘의 지난 24시간 평균 행복도의 십의 자리만큼(0~10개) 받아요. 그 밖에 그날 처음 들어오면 ${REWARD.attend}개, 하루 한 번 예쁨에 따라 용돈 ${allowance(0)}~${allowance(100)}개, 그날 첫 일기 ${REWARD.diary}개, 먼지 하나를 치우면 ${REWARD.clean}개를 받아요.`,
    },
    {
      key: "sleep",
      icon: "moon",
      title: "잠",
      body: `${hourWord(SLEEP_FROM)}부터 ${hourWord(SLEEP_TO)}까지는 대개 침대에서 자요. 내가 블라썸을 보고 있는 동안에는 내 캐릭터가 자러 가지 않아요. 자는 상대를 누르면 언제부터 잤고 언제쯤 깨는지 보여요.`,
    },
    {
      key: "wear",
      icon: "shirt",
      title: "옷",
      body: `옷은 상점의 옷 칸에서 사고, 옷장·행거·옷걸이 스탠드를 눌러 갈아입어요. 방의 옷 가구에 걸 수 있는 만큼만 살 수 있어요(${closets.join(", ")}, 둘의 옷을 함께 세요).`,
    },
    {
      key: "store",
      icon: "box",
      title: "물건 넣어 두기",
      body: `방에서 뺀 물건은 수납 가구 안에 들어가요(${biggest.name} ${biggest.holds}칸처럼 가구마다 칸 수가 달라요). 방에 빈자리가 없으면 산 물건도 수납 가구로 들어가고, 수납 가구까지 다 차면 더 사지 못해요.`,
    },
    {
      key: "essentials",
      icon: "home",
      title: "꼭 있어야 하는 가구",
      body: `${needed.slice(0, -1).join(", ")}, ${josa(needed[needed.length - 1], "은", "는")} 방에 하나씩은 있어야 해서 마지막 하나는 넣어 둘 수 없어요.`,
    },
  ];
}

/** 안내 시트: 맨 위에 꾹 눌러 꾸미기와 '지금 꾸미기', 그 아래 기본 규칙 */
export function GuideSheet({ home, onDecorate, onClose }: { home: HomeView; onDecorate: () => void; onClose: () => void }) {
  const hold = useId();
  const rules = useId();
  return (
    <Sheet open onClose={onClose} title="블라썸 안내">
      <section className="rounded-xl bg-glass p-4" aria-labelledby={hold}>
        <div className="flex items-center gap-3">
          <HoldHint />
          <h3 id={hold} className="text-title font-semibold">
            꾹 눌러 꾸미기
          </h3>
        </div>
        <p className="mt-2 text-ui text-dim">방 안 아무 곳이나 꾹 누르고 있으면 고리가 차오르고, 다 차면 꾸미기가 열려요. 물건을 꾹 누르면 그 물건을 들어 올려 바로 옮겨요.</p>
        <p className="mt-2 text-ui text-dim">초·무드등 같은 작은 소품은 책상·탁자·책장 위로 끌면 그 위에 올라가요. 가구를 옮기면 위의 소품도 같이 가요.</p>
        <button type="button" className="btn btn-approve mt-3 h-11 w-full text-ui" onClick={onDecorate}>
          지금 꾸미기
        </button>
      </section>
      <section className="mt-6" aria-labelledby={rules}>
        <h3 id={rules} className="mb-2 text-title font-semibold">
          기본 규칙
        </h3>
        <ul className="divide-y divide-edge-soft overflow-hidden rounded-xl bg-glass">
          {guideRules(home).map((r) => (
            <li key={r.key} className="flex gap-3 px-4 py-3" data-rule={r.key}>
              <Icon name={r.icon} className="mt-0.5 size-5 shrink-0 text-dim" />
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold">{r.title}</p>
                <p className="mt-0.5 text-ui text-dim">{r.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </Sheet>
  );
}
