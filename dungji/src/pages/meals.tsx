// 끼니 시각 고르기(shared/meals.ts 의 규칙): 아침은 하루 어느 때나 30분 단위로, 점심은 아침 4~7시간 뒤, 저녁은 점심
// 4~9시간 뒤에서만 고른다. 앞 끼니를 바꾸면 뒤 끼니는 간격을 지키며 고를 수 있는 시각 안으로 옮긴다. 저녁에서 다음 아침까지는
// 하루에서 앞의 두 간격을 뺀 시간(8~16시간)이라 따로 고르지 않고 한 줄로 알린다. 블라썸을 만들 때(현관)와 설정에서 쓴다.

import { useId } from "react";
import { breakfastOptions, dinnerOptions, fitMealTimes, hoursText, lunchOptions, mealClock, MEAL_NAMES, nightGap, type MealTimes } from "../../shared/meals";

export function MealTimesField({
  value,
  onChange,
  look,
  legend = "끼니 시각",
  hint,
}: {
  value: MealTimes;
  onChange: (t: MealTimes) => void;
  /** entry: 현관 카드의 칸, sheet: 설정 시트의 칸 */
  look: "entry" | "sheet";
  legend?: string;
  hint?: string;
}) {
  const id = useId();
  const [b, l] = value;
  const options = [breakfastOptions(), lunchOptions(b), dinnerOptions(l)];
  const set = (i: number, m: number) => onChange(fitMealTimes(value.map((v, k) => (k === i ? m : v)) as MealTimes));
  return (
    <fieldset className={`meal-times is-${look}`} aria-describedby={`${id}-gap`}>
      <legend className={look === "entry" ? "entry-label" : "mb-1.5 block text-ui font-semibold"}>{legend}</legend>
      {hint && <p className={look === "entry" ? "entry-hint meal-times-hint" : "mb-2 text-aside text-dim"}>{hint}</p>}
      <div className="meal-times-rows">
        {MEAL_NAMES.map((name, i) => (
          <label key={name} className="meal-times-row" htmlFor={`${id}-${i}`}>
            <span className="meal-times-name">{name}</span>
            <select id={`${id}-${i}`} className={look === "entry" ? "entry-input meal-times-select" : "field meal-times-select"} value={value[i]} onChange={(e) => set(i, Number(e.target.value))}>
              {options[i].map((m) => (
                <option key={m} value={m}>
                  {mealClock(m)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p id={`${id}-gap`} className={look === "entry" ? "entry-hint" : "mt-1.5 text-aside text-dim"}>
        점심은 아침 4~7시간 뒤, 저녁은 점심 4~9시간 뒤예요. 저녁부터 다음 아침까지는 {hoursText(nightGap(value))}이에요.
      </p>
    </fieldset>
  );
}
