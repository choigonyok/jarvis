// 탭 바의 '별'과 '이벤트' 칸(DESIGN.md '화면 구조').
//  - 별: 내 별, 충전 꾸러미, 별 내역(more.tsx 의 StarsBody). 별은 사서만 얻는다.
//  - 이벤트: 맨 위에 이달의 시즌 패스 배너(지는 해와 그달의 시즌 물건), 그 아래 기간 한정 행사(이달의 것, 주제 집들이, 날씨 장수).

import type { HomeView } from "../../shared/api";
import { monthDay, monthOf, onSale, PASS_LEVEL_XP, PASS_LEVELS, seasonDef, seasonGoods, seasonLastDay, themeOf, weekKey, weekLastDay, goodOf } from "../../shared/goods";
import { starsShown } from "../lib/stars";
import { wearShown } from "../life/drawn";
import { Icon } from "../ui/icons";
import { GoodThumb, StarsBody } from "./more";
import { passReady } from "./more-menu";

export function StarsPanel() {
  return (
    <section aria-label="별">
      <StarsBody />
    </section>
  );
}

/** 이달의 시즌 상품(상점 '이달의 것' 칸과 같은 것: 별로 살 길이 없으면 별 물건은 감춘다) */
export function seasonOnSale(home: HomeView, t = Date.now()) {
  const starsOk = starsShown(home);
  return seasonGoods(monthOf(t)).filter((k) => onSale(k, t) && (starsOk || !goodOf(k)?.stars) && (goodOf(k)?.type !== "wear" || wearShown(k)));
}

export function EventsPanel({
  home,
  onPass,
  onSeason,
  onContest,
  onPeddler,
}: {
  home: HomeView;
  onPass: () => void;
  onSeason: () => void;
  onContest: () => void;
  onPeddler: () => void;
}) {
  const now = Date.now();
  const month = monthOf(now);
  const season = seasonDef(month);
  const pass = home.pass;
  const ready = passReady(home);
  const goods = seasonGoods(month);
  const onShelf = seasonOnSale(home, now);
  const theme = themeOf(weekKey(now));
  return (
    <div className="events">
      {pass && (
        <section className="event-pass" aria-labelledby="event-pass-title">
          <span className="event-pass-sun" aria-hidden />
          <div className="event-pass-goods" aria-hidden>
            {goods.slice(0, 3).map((k) => (
              <GoodThumb key={k} k={k} className="event-pass-good" />
            ))}
          </div>
          <div className="event-pass-text">
            <h3 id="event-pass-title" className="event-pass-title">
              {month}월 시즌 패스
            </h3>
            <p className="event-pass-sub">{season ? `${season.name}, ${season.blurb}` : "함께 지낸 만큼 쌓이는 이달의 패스"}</p>
            <ol className="event-pass-track" aria-label={`${PASS_LEVELS}단계 중 ${pass.level}단계`}>
              {Array.from({ length: PASS_LEVELS }, (_, i) => (
                <li key={i} className={i < pass.level ? "is-on" : undefined} />
              ))}
            </ol>
            <p className="event-pass-line">
              {pass.level >= PASS_LEVELS ? (
                "끝 단계까지 왔어요"
              ) : (
                <>
                  <b className="tnum">{pass.level}단계</b>
                  <span className="tnum"> 다음 단계까지 {PASS_LEVEL_XP - (pass.xp - pass.level * PASS_LEVEL_XP)}점</span>
                </>
              )}
            </p>
            <button type="button" className="btn btn-approve event-pass-go" onClick={onPass}>
              {ready ? `받을 것 ${ready}개 받기` : "패스 보기"}
            </button>
            <p className="event-pass-until">{monthDay(seasonLastDay(now))}까지</p>
          </div>
        </section>
      )}

      <section aria-labelledby="events-limited">
        <h3 id="events-limited" className="events-head">
          기간 한정
        </h3>
        <ul className="events-list">
          {onShelf.length > 0 && (
            <li>
              <button type="button" className="event-row focus-ring" onClick={onSeason}>
                <GoodThumb k={onShelf[0]} className="event-row-thumb" />
                <span className="min-w-0 flex-1">
                  <span className="event-row-title">{season ? `${month}월의 것: ${season.name}` : `${month}월의 것`}</span>
                  <span className="event-row-line">{monthDay(seasonLastDay(now))}까지만 상점에 나와요.</span>
                </span>
                <Icon name="forward" className="size-4 shrink-0 text-dim" />
              </button>
            </li>
          )}
          <li>
            <button type="button" className="event-row focus-ring" onClick={onContest}>
              <span className="event-row-icon" aria-hidden>
                <Icon name="trophy" className="size-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="event-row-title">주제 집들이: {theme}</span>
                <span className="event-row-line">{monthDay(weekLastDay(now))}까지 방을 내고, 이웃 방을 골라요.</span>
              </span>
              <Icon name="forward" className="size-4 shrink-0 text-dim" />
            </button>
          </li>
          {home.peddler && (
            <li>
              <button type="button" className="event-row focus-ring" onClick={onPeddler}>
                <GoodThumb k={home.peddler.stock[0]} className="event-row-thumb" />
                <span className="min-w-0 flex-1">
                  <span className="event-row-title">날씨 장수</span>
                  <span className="event-row-line">{home.peddler.sky === "snow" ? "눈 오는 날에만" : "비 오는 날에만"} 오는 장수가 왔어요. 오늘만 팔아요.</span>
                </span>
                <Icon name="forward" className="size-4 shrink-0 text-dim" />
              </button>
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
