import { useEffect, useRef, useState, type ReactNode } from "react";
import { FISH, ITEMS, itemDef, plantDef, THEMES, type ItemDef, type ItemGroup } from "../../shared/catalog";
import type { HomeResponse, HomeView, LedgerRow, Me, Privacy, Wardrobe } from "../../shared/api";
import { DEFAULT_LOOKS, WEARS, type Look, type WearDef, type WearSlot } from "../../shared/look";
import type { Outlook } from "../../shared/outlook";
import { DEFAULT_MEALS, type MealTimes } from "../../shared/meals";
import { PLACES } from "../../shared/places";
import { sellPrice } from "../../shared/rules";
import { boxesOf, closetFits, holdsOf, insideOf, loose } from "../../shared/storage";
import { UNSET_HOME_NAMES } from "../../shared/news";
import { goodOf, isBirthday, monthDay, monthOf, onSale, seasonDef, seasonGoods, seasonLastDay, tagLine } from "../../shared/goods";
import { ApiError, del, get, patch, post, put } from "../lib/api";
import { EMBEDDED } from "../lib/embed";
import { setThemeChoice, themeChoice, type ThemeChoice } from "../lib/theme";
import { josa } from "../lib/josa";
import { starsShown } from "../lib/stars";
import { wearShown } from "../life/drawn";
import { OUTSIDE_HOST } from "../lib/site";
import { stamp, todayKey } from "../lib/time";
import { useToast } from "../lib/toast";
import { FishThumb, ItemThumb, ThemeThumb } from "../room/Thumb";
import { Petals, Icon, Price as Cost, Stars } from "../ui/icons";
import { BirthdayInput, GiftNote, GoodThumb, StarsBody, WishButton, WishBody, buyGood } from "./more";
import { ClosetLine, CollectionBody, GiftsBody, Portrait } from "./nest-sheets";
import { inviteHow, useInviteShare } from "./invite";
import { OauthLinkRows } from "./oauth-link";
import { BgmSetting } from "./bgm-setting";
import { PushSetting } from "./push-setting";
import { MealTimesField } from "./meals";
import { OutlookField } from "./outlook-setting";
import { PROVIDERS, PROVIDER_TEXT } from "../../shared/oauth";
import { useConfirm } from "../ui/confirm";
import { Sheet } from "../ui/sheet";
import { stageName, type HomeActions } from "./Home";

export type ShopTab = ItemGroup | "season" | "wear" | "rug" | "plant" | "tank" | "fish" | "wall" | "theme";
/** 상점의 다섯 칸: 사기, 찜, 선물함(받은 선물 열기), 도감, 별(내 별·충전·내역) */
export type ShopView = "buy" | "wishes" | "gifts" | "collection" | "stars";
const SHOP_TABS: [ShopTab, string][] = [
  ["season", "이달의 것"],
  ["wear", "옷"],
  ["furniture", "가구"],
  ["kitchen", "주방·가전"],
  ["light", "조명"],
  ["hobby", "장식·취미"],
  ["rug", "러그"],
  ["plant", "화분"],
  ["tank", "어항"],
  ["fish", "물고기"],
  ["wall", "벽 장식"],
  ["theme", "벽지·바닥"],
];

/** 그 칸에 나오는 물건: 바닥 물건은 상점 칸(group, 없으면 가구), 러그·화분·어항·벽 장식은 종류로 */
function onShelf(d: ItemDef, tab: ShopTab) {
  // 시즌 것은 '이달의 것' 칸에만, 장수·기념일·집들이 것은 상점에 없다. 옷 칸은 물건이 아니라 옷(WEARS)이다.
  if (d.limited || d.peddler || d.season || tab === "season" || tab === "wear") return false;
  if (tab === "rug") return d.kind === "floor" && Boolean(d.under);
  if (tab === "plant" || tab === "tank" || tab === "wall") return d.kind === tab;
  return d.kind === "floor" && !d.under && (d.group ?? "furniture") === tab;
}

/** 옷 칸 안의 종류: 옷장의 칸에서 누구나 가진 캐릭터를 뺀 것(파는 옷이 있는 종류만 보인다) */
const WEAR_KINDS: [WearSlot, string][] = [
  ["outfit", "옷"],
  ["hat", "모자"],
  ["cape", "망토"],
  ["glasses", "안경"],
  ["color", "색"],
  ["hood", "후드"],
];

function Price({ n, coins }: { n: number; coins: number }) {
  return <Petals n={n} className={`text-ui font-semibold ${coins < n ? "text-dim" : ""}`} />;
}

// ── 상점 ─────────────────────────────────────────────────────────

/**
 * 상점 카드 한 장: 오른쪽 위 모서리에 찜, 그림·이름·한 줄·값(가진 수), 사기, 그 아래 놓아 보기와 선물.
 * 좁은 폰(두 줄 카드가 110px 남짓)에서도 한 줄에 들어가게 선물은 그림 단추다.
 */
function ShopCard({
  k,
  thumb,
  name,
  blurb,
  price,
  owned = 0,
  canBuy,
  canGift = canBuy,
  buyLabel,
  onBuy,
  onTry,
  onGift,
}: {
  k: string;
  thumb: ReactNode;
  name: string;
  blurb?: string;
  price: ReactNode;
  owned?: number;
  canBuy: boolean;
  /** 선물 단추를 누를 수 있나(없으면 canBuy): 가진 옷도 한 벌 더 사서 선물한다 */
  canGift?: boolean;
  buyLabel: string;
  onBuy: () => void;
  onTry?: () => void;
  onGift?: () => void;
}) {
  return (
    <li className="relative flex flex-col items-center rounded-xl bg-glass p-3 text-center">
      <WishButton k={k} className="absolute top-0 right-0" />
      {thumb}
      <p className="mt-1 text-body leading-tight font-semibold">{name}</p>
      {blurb && <p className="mt-0.5 text-aside leading-snug text-dim">{blurb}</p>}
      <p className="mt-1 flex flex-wrap items-center justify-center gap-x-2">
        {price}
        {owned > 0 && <span className="tnum text-meta text-dim">가진 것 {owned}</span>}
      </p>
      <button type="button" disabled={!canBuy} onClick={onBuy} className="btn btn-approve mt-2 h-11 w-full text-ui">
        {buyLabel}
      </button>
      {(onTry || onGift) && (
        <div className="mt-1.5 flex w-full gap-1">
          {onTry && (
            <button type="button" className="btn btn-pill h-11 min-h-0 min-w-0 flex-1 px-1 text-aside" onClick={onTry}>
              <Icon name="eye" className="size-4 shrink-0 max-[359px]:hidden" />
              놓아 보기
            </button>
          )}
          {onGift &&
            (onTry ? (
              <button type="button" disabled={!canGift} className="btn btn-pill size-11 min-h-0 shrink-0 px-0" aria-label={`${name} 선물하기`} title="선물하기" onClick={onGift}>
                <Icon name="gift" className="size-[18px]" />
              </button>
            ) : (
              <button type="button" disabled={!canGift} className="btn btn-pill h-11 min-h-0 flex-1 px-1 text-aside" aria-label={`${name} 선물하기`} onClick={onGift}>
                <Icon name="gift" className="size-4" />
                선물하기
              </button>
            ))}
        </div>
      )}
    </li>
  );
}

/** 상점에서 찾을 때 견줄 글: 이름과 한 줄 소개(띄어쓰기 없이) */
const plain = (s: string) => s.replace(/\s+/g, "");

export function ShopSheet({
  home,
  actions,
  initialTab,
  initialView,
  tankId,
  onClose,
}: {
  home: HomeView;
  actions: HomeActions;
  initialTab?: ShopTab;
  initialView?: ShopView;
  tankId?: string;
  onClose: () => void;
}) {
  const [view, setView] = useState<ShopView>(initialView ?? "buy");
  const gifts = home.gifts ?? 0;
  const season = seasonDef(monthOf(Date.now()));
  const stars = home.stars ?? 0;
  const starsOk = starsShown(home);
  // 시즌 것은 별로 산다: 별을 얻을 길이 없는 사람에게는 칸째 감춘다(그러면 처음 여는 칸은 가구).
  const seasonKeys = seasonGoods(monthOf(Date.now())).filter((k) => onSale(k, Date.now()) && (starsOk || !goodOf(k)?.stars) && (goodOf(k)?.type !== "wear" || wearShown(k)));
  const [tab, setTab] = useState<ShopTab>(initialTab ?? (seasonKeys.length ? "season" : "furniture"));
  const [gift, setGift] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [can, setCan] = useState(false);
  const partner = home.members.length > 1;
  const tabsRef = useRef<HTMLDivElement>(null);
  // 칸이 열 개라 줄이 옆으로 넘어간다: 고른 칸(처음 열 때의 물고기 칸 같은)이 늘 보이게
  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [tab]);
  const coins = home.coins ?? 0;
  const tanks = home.items.filter((i) => i.place === "room" && i.tank);
  const [tank, setTank] = useState<string | undefined>(tankId ?? tanks[0]?.id);
  const affordable = (feathers: number, starCost = 0) => (starCost ? stars >= starCost : coins >= feathers);
  const owned = (key: string) => home.items.filter((i) => i.key === key).length;
  const shown = (d: ItemDef) => (starsOk || !d.stars) && (!can || affordable(d.price, d.stars));
  const list: ItemDef[] = ITEMS.filter((i) => onShelf(i, tab) && shown(i));
  const needle = plain(q);
  const found = needle ? ITEMS.filter((d) => SHOP_TABS.some(([t]) => onShelf(d, t)) && shown(d) && plain(`${d.name}${d.blurb ?? ""}`).includes(needle)) : [];
  const foundThemes = needle ? THEMES.filter((t) => plain(t.name).includes(needle) && (!can || home.themes?.includes(t.key) || coins >= t.price)) : [];

  // 옷: 가진 옷과 옷 자리는 옷장(GET /wardrobe)에서 읽는다 - 옷 칸을 열거나 찾을 때 한 번
  const [ward, setWard] = useState<Wardrobe | null>(null);
  const [wearKind, setWearKind] = useState<WearSlot>("outfit");
  const wantWard = tab === "wear" || Boolean(needle);
  useEffect(() => {
    if (!wantWard || ward) return;
    let live = true;
    get<{ wardrobe: Wardrobe }>("/wardrobe")
      .then((r) => live && setWard(r.wardrobe))
      .catch(() => actions.say("옷을 꺼내 오지 못했어요."));
    return () => {
      live = false;
    };
  }, [wantWard, ward, actions]);
  const hasWear = (k: string) => Boolean(ward?.owned.includes(k));
  // 파는 옷: 누구나 가진 것은 빼고, 손그림에 보이는 것, 지금 파는 것(가진 시즌 옷은 남긴다), 별 옷은 별을 얻을 길이 있을 때만
  const wearOnShelf = (w: WearDef) => !w.free && wearShown(w.key) && (onSale(w.key, Date.now()) || hasWear(w.key)) && (starsOk || !w.stars || hasWear(w.key));
  const hangRoom = ward ? closetFits(ward.closet) : true;
  const wearOk = (w: WearDef) => !hasWear(w.key) && hangRoom && affordable(w.price, w.stars);
  const wearKinds = WEAR_KINDS.filter(([k]) => WEARS.some((w) => w.slot === k && wearOnShelf(w)));
  const wears = WEARS.filter((w) => w.slot === wearKind && wearOnShelf(w) && (!can || wearOk(w)));
  const foundWears = needle && ward ? WEARS.filter((w) => wearOnShelf(w) && (!can || wearOk(w)) && plain(`${w.name}${w.blurb}`).includes(needle)) : [];

  const buyItem = async (key: string) => {
    const r = await actions.act("/shop/item", { key });
    if (r?.added?.place === "room") actions.arrange(r.added.id);
  };

  /** 옷 사기: 내 옷장으로(짝 옷이면 짝은 상대에게 상자로). 옷 자리가 모자라면 서버가 까닭을 말한다. */
  const buyWear = async (w: WearDef) => {
    try {
      const r = await post<{ wardrobe: Wardrobe }>("/shop/wear", { key: w.key, for: "me" });
      setWard(r.wardrobe);
      await actions.reload();
      actions.say(w.pair ? `${josa(w.name, "을", "를")} 샀어요. 짝은 상대에게 상자로 갔어요` : `${josa(w.name, "을", "를")} 샀어요. 옷장이나 옷걸이를 눌러 입어요`);
    } catch (e) {
      actions.say(e instanceof ApiError ? e.message : "사지 못했어요.");
    }
  };

  /** 옷 한 장: 내 캐릭터가 그 옷을 입은 모습(색이면 그 색, 상황복이면 그 옷), 가진 옷은 '가진 옷'에 선물만 */
  const wearCard = (w: WearDef) => {
    const has = hasWear(w.key);
    const ok = affordable(w.price, w.stars);
    const base = ward?.look ?? DEFAULT_LOOKS[0];
    const look: Look = w.slot === "outfit" ? base : { ...base, [w.slot]: w.key };
    const when = w.season ? `${w.season}월에만 팔아요` : w.pair ? "둘이 한 벌씩 받아요" : null;
    const giftable = partner && !w.pair && onSale(w.key, Date.now()) && !ward?.partnerHas.includes(w.key);
    return (
      <ShopCard
        key={w.key}
        k={w.key}
        thumb={<Portrait look={look} outfit={w.slot === "outfit" ? w.key : base.outfits.day} className="h-20 w-16" />}
        name={w.name}
        blurb={when ? `${w.blurb}. ${when}` : w.blurb}
        price={<Cost feathers={w.stars ? 0 : w.price} stars={w.stars ?? 0} className={`text-ui font-semibold ${ok ? "" : "text-dim"}`} />}
        canBuy={!has && ok && hangRoom}
        canGift={ok && hangRoom}
        buyLabel={has ? "가진 옷" : !hangRoom ? "걸 자리가 없어요" : ok ? "사기" : w.stars ? "별이 모자라요" : "꽃잎이 모자라요"}
        onBuy={() => void buyWear(w)}
        onGift={giftable ? () => setGift(w.key) : undefined}
      />
    );
  };

  const itemCard = (d: ItemDef) => {
    const ok = affordable(d.price, d.stars);
    return (
      <ShopCard
        key={d.key}
        k={d.key}
        thumb={<ItemThumb itemKey={d.key} className="h-20 w-full" />}
        name={d.name}
        blurb={d.blurb}
        price={d.stars ? <Stars n={d.stars} className={`text-ui font-semibold ${ok ? "" : "text-dim"}`} /> : <Price n={d.price} coins={coins} />}
        owned={owned(d.key)}
        canBuy={ok}
        buyLabel={ok ? "사기" : d.stars ? "별이 모자라요" : "꽃잎이 모자라요"}
        onBuy={() => void buyItem(d.key)}
        onTry={() => actions.tryItem(d.key)}
        onGift={partner ? () => setGift(d.key) : undefined}
      />
    );
  };

  const themeCard = (t: (typeof THEMES)[number]) => {
    const mine = home.themes?.includes(t.key);
    const using = home.wallpaper === t.key || home.floor === t.key;
    return (
      <li key={t.key} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
        <ThemeThumb themeKey={t.key} className="size-16 rounded-lg" />
        <p className="mt-1 text-body font-semibold">{t.name}</p>
        <p className="text-aside text-dim">{t.kind === "wallpaper" ? "벽지" : "바닥"}</p>
        {mine ? <p className="text-aside text-dim">가진 것</p> : <Price n={t.price} coins={coins} />}
        <button type="button" disabled={using || (!mine && coins < t.price)} onClick={() => void actions.act("/shop/theme", { key: t.key })} className="btn btn-approve mt-2 h-11 w-full text-ui">
          {using ? "쓰는 중" : mine ? "바르기" : coins < t.price ? "꽃잎이 모자라요" : "사서 바르기"}
        </button>
        {!using && (
          <button type="button" className="btn btn-pill mt-1.5 h-11 w-full text-aside" onClick={() => actions.previewTheme(t.key)}>
            <Icon name="eye" className="size-4" />
            방에 대 보기
          </button>
        )}
      </li>
    );
  };

  return (
    <Sheet
      open
      onClose={onClose}
      drawer
      title={
        <span className="flex items-center gap-3">
          상점 <Petals n={coins} className="text-field font-semibold" /> {starsOk && <Stars n={stars} className="text-field font-semibold" />}
        </span>
      }
      label="상점"
    >
      <div className="mb-3 flex gap-1 rounded-xl bg-well p-1" role="tablist" aria-label="상점에서 볼 것">
        {(
          [
            ["buy", "사기"],
            ["wishes", "찜"],
            ["gifts", "선물함"],
            ["collection", "도감"],
            ["stars", "별"],
          ] as const
        ).map(([k, name]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={view === k}
            aria-label={k === "gifts" && gifts ? `선물함, 열지 않은 선물 ${gifts}개` : undefined}
            onClick={() => setView(k)}
            className={`btn relative h-11 min-h-0 flex-1 px-1 text-ui ${view === k ? "btn-raised" : "text-dim"}`}
          >
            {name}
            {k === "gifts" && gifts > 0 && (
              <span className="tnum shop-view-badge" aria-hidden>
                {gifts}
              </span>
            )}
          </button>
        ))}
      </div>
      {view === "wishes" ? (
        <WishBody home={home} actions={actions} onBrowse={() => setView("buy")} onSent={onClose} />
      ) : view === "gifts" ? (
        <GiftsBody actions={actions} onBrowse={() => setView("buy")} />
      ) : view === "collection" ? (
        <CollectionBody />
      ) : view === "stars" ? (
        <StarsBody />
      ) : (
        buyView()
      )}
      {gift && <GiftNote k={gift} home={home} actions={actions} onClose={() => setGift(null)} onSent={onClose} />}
    </Sheet>
  );

  /** 사기 칸(렌더 도우미: 구성 요소로 두면 그릴 때마다 새로 붙어 찾기 칸이 손을 잃는다) */
  function buyView() {
    return (
      <>
      <div className="mb-3 flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">상점에서 찾기</span>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-dim" />
          <input type="search" className="field pl-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder="물건 이름으로 찾기" maxLength={20} enterKeyHint="search" />
        </label>
        <button
          type="button"
          aria-pressed={can}
          onClick={() => setCan((v) => !v)}
          className={`focus-ring h-12 shrink-0 rounded-full border px-3.5 text-ui ${can ? "border-edge bg-glass-raised font-medium text-foreground" : "border-edge-soft text-dim"}`}
        >
          살 수 있는 것만
        </button>
      </div>

      {needle ? (
        <>
          <p className="mb-3 text-ui text-dim" role="status">
            {found.length + foundThemes.length + foundWears.length
              ? `‘${q.trim()}’ 찾은 것 ${found.length + foundThemes.length + foundWears.length}개`
              : `‘${q.trim()}’ 같은 물건이 없어요. 다른 이름으로 찾아보세요.`}
          </p>
          {found.length + foundThemes.length + foundWears.length > 0 && (
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {found.map(itemCard)}
              {foundThemes.map(themeCard)}
              {foundWears.map(wearCard)}
            </ul>
          )}
        </>
      ) : (
        <>
          <div ref={tabsRef} className="scroll-row -mx-5 mb-3 flex gap-1.5 overflow-x-auto px-5 pb-1" role="tablist" aria-label="상점 칸">
            {SHOP_TABS.filter(([t]) => t !== "season" || seasonKeys.length).map(([t, name]) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`focus-ring h-11 shrink-0 rounded-full border px-4 text-ui ${tab === t ? "border-edge bg-glass-raised font-medium text-foreground" : "border-transparent text-dim hover:text-foreground"}`}>
                {name}
              </button>
            ))}
          </div>

          {tab !== "fish" && tab !== "theme" && tab !== "season" && tab !== "wear" && (
            <p className="mb-3 text-aside text-dim">산 물건은 방의 빈자리에 놓이고, 바로 옮길 수 있어요. 방이 꽉 차면 서랍장 같은 수납 가구에 들어가요. ‘놓아 보기’로 사기 전에 방에 둬 볼 수 있어요.</p>
          )}

          {tab === "season" ? (
            <>
              <p className="mb-3 text-ui">
                <b className="font-semibold">{season ? `${monthOf(Date.now())}월 · ${season.name}` : "이달의 것"}</b>
                <span className="text-dim"> · {monthDay(seasonLastDay(Date.now()))}까지만 팔아요. 별로 사요.</span>
              </p>
              <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {seasonKeys
                  .filter((k) => !can || affordable(goodOf(k)!.feathers, goodOf(k)!.stars))
                  .map((k) => {
                    const g = goodOf(k)!;
                    const isItem = g.type === "item";
                    const ok = affordable(g.feathers, g.stars);
                    return (
                      <ShopCard
                        key={k}
                        k={k}
                        thumb={<GoodThumb k={k} className="h-20 w-full" />}
                        name={g.name}
                        blurb={g.blurb}
                        price={<Cost feathers={g.feathers} stars={g.stars} className={`text-ui font-semibold ${ok ? "" : "text-dim"}`} />}
                        owned={isItem ? owned(k) : 0}
                        canBuy={ok}
                        buyLabel={ok ? "사기" : g.stars ? "별이 모자라요" : "꽃잎이 모자라요"}
                        onBuy={async () => {
                          if (isItem) await buyItem(k);
                          else if (await buyGood(actions, k)) actions.say(`${josa(g.name, "을", "를")} 샀어요. 방의 옷장이나 옷걸이를 눌러 입어요`);
                        }}
                        onTry={isItem ? () => actions.tryItem(k) : undefined}
                        onGift={partner ? () => setGift(k) : undefined}
                      />
                    );
                  })}
              </ul>
            </>
          ) : tab === "wear" ? (
            !ward ? (
              <p className="py-10 text-center text-body text-dim">옷을 꺼내 오는 중</p>
            ) : (
              <>
                <p className="text-aside text-dim">산 옷은 옷장·행거·옷걸이 스탠드를 눌러 갈아입어요. 옷 가구에 걸 수 있는 만큼만 사요.</p>
                <ClosetLine closet={ward.closet} />
                <div className="mt-3 mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="옷 종류">
                  {wearKinds.map(([k, name]) => (
                    <button key={k} type="button" role="radio" aria-checked={wearKind === k} onClick={() => setWearKind(k)} className={`h-11 rounded-full px-3.5 text-aside ${wearKind === k ? "bg-glass-raised font-semibold ring-1 ring-foreground" : "bg-well text-dim"}`}>
                      {name}
                    </button>
                  ))}
                </div>
                {wears.length ? (
                  <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">{wears.map(wearCard)}</ul>
                ) : (
                  <p className="rounded-xl bg-glass px-4 py-6 text-center text-body text-dim">지금 살 수 있는 옷이 이 칸에 없어요.</p>
                )}
              </>
            )
          ) : tab === "fish" ? (
            tanks.length === 0 ? (
              <div className="rounded-xl bg-glass p-4 text-body">
                물고기는 방에 놓인 어항에서 살아요.
                <button type="button" className="btn btn-approve mt-3 w-full" onClick={() => setTab("tank")}>
                  어항 보러 가기
                </button>
              </div>
            ) : (
              <>
                {tanks.length > 1 && (
                  <div className="mb-3 flex gap-2">
                    {tanks.map((t) => (
                      <button key={t.id} type="button" onClick={() => setTank(t.id)} className={`h-11 rounded-full px-3 text-ui ${tank === t.id ? "bg-glass-raised font-semibold" : "bg-glass"}`}>
                        {itemDef(t.key)?.name} {t.tank!.fish.length}/{t.tank!.capacity}
                      </button>
                    ))}
                  </div>
                )}
                <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {FISH.filter((f) => !can || coins >= f.price).map((f) => {
                    const target = tanks.find((t) => t.id === tank) ?? tanks[0];
                    const roomy = target.tank!.fish.length < target.tank!.capacity;
                    return (
                      <li key={f.key} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
                        <FishThumb species={f.key} className="h-12 w-20" />
                        <p className="mt-1 text-body font-semibold">{f.name}</p>
                        <Price n={f.price} coins={coins} />
                        <button type="button" disabled={coins < f.price || !roomy} onClick={() => void actions.act("/shop/fish", { species: f.key, tankId: target.id })} className="btn btn-approve mt-2 h-11 min-h-0 w-full text-ui">
                          {!roomy ? "어항이 꽉 찼어요" : coins < f.price ? "꽃잎이 모자라요" : "들이기"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )
          ) : tab === "theme" ? (
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">{THEMES.filter((t) => !can || home.themes?.includes(t.key) || coins >= t.price).map(themeCard)}</ul>
          ) : list.length ? (
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">{list.map(itemCard)}</ul>
          ) : (
            <p className="rounded-xl bg-glass px-4 py-6 text-center text-body text-dim">지금 꽃잎으로 살 수 있는 것이 이 칸에 없어요.</p>
          )}
        </>
      )}
      </>
    );
  }
}

// ── 수납 가구 ───────────────────────────────────────────────────

/** 수납 가구의 칸: 칸마다 한 줄, 넣은 칸은 채운다(냉장고 시트도 같은 눈금) */
export function Slots({ used, holds }: { used: number; holds: number }) {
  return (
    <span className="box-slots" role="img" aria-label={`${holds}칸 중 ${used}칸`}>
      {Array.from({ length: holds }, (_, i) => (
        <span key={i} className={i < used ? "is-full" : undefined} />
      ))}
    </span>
  );
}

/** 넣어 둔 물건 한 장: 방에 두기, 이웃에게 보내기, 팔기(여기에 넣기는 어느 가구에도 들지 않은 것만) */
function StoredCard({ item, actions, into }: { item: HomeView["items"][number]; actions: HomeActions; into?: () => void }) {
  const confirm = useConfirm();
  const def = itemDef(item.key)!;
  const fish = item.tank?.fish.length ?? 0;
  const refund = def.stars ? 0 : sellPrice(def.price);
  return (
    <li className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
      <ItemThumb itemKey={item.key} view={item} className="h-16 w-full" />
      <p className="mt-1 text-body leading-tight font-semibold">{def.name}</p>
      {item.tag && <p className="text-meta text-dim">{tagLine(item.tag.from, item.tag.occasion)}</p>}
      {fish > 0 && <p className="text-meta text-dim">물고기 {fish}마리와 함께</p>}
      {into && (
        <button type="button" onClick={into} className="btn btn-raised mt-2 h-11 w-full text-ui">
          여기에 넣기
        </button>
      )}
      <button
        type="button"
        onClick={async () => {
          const r = await actions.act(`/items/${item.id}/place`);
          if (r) actions.arrange(item.id);
        }}
        className={`btn btn-approve h-11 w-full text-ui ${into ? "mt-1.5" : "mt-2"}`}
      >
        방에 두기
      </button>
      {def.kind !== "tank" && (
        <button type="button" onClick={() => actions.openSheet({ kind: "sendGift", id: item.id })} className="btn btn-pill mt-1.5 h-11 w-full text-ui">
          <Icon name="gift" className="size-4" />
          이웃에게 보내기
        </button>
      )}
      <button
        type="button"
        onClick={async () => {
          const ok = await confirm({
            title: `${josa(def.name, "을", "를")} 팔까요?`,
            detail: `${refund ? `꽃잎 ${refund}개를 받고` : "꽃잎 없이"} 사라져요.${item.tag ? " 꼬리표도 함께 사라져요." : ""}${fish > 0 ? ` 안의 물고기 ${fish}마리도 보내요.` : ""} 되돌릴 수 없어요.`,
            verb: "팔기",
          });
          if (ok) void actions.act(`/items/${item.id}/sell`);
        }}
        className="btn btn-pill mt-1.5 h-11 w-full text-ui"
      >
        팔기 <Petals n={refund} />
      </button>
    </li>
  );
}

/**
 * 수납 가구 하나: 그 안에 넣어 둔 물건(꺼내기·보내기·팔기)과 칸. 어느 가구에도 들지 않은 물건이 있으면 아래에 따로 보이고
 * 이 가구에 넣을 수 있다. 가구 자체는 '옮기기'로 꾸미기에 들어간다(넣어 두려면 안이 비어 있어야 한다).
 */
export function BoxSheet({ home, boxId, actions, onClose }: { home: HomeView; boxId: string; actions: HomeActions; onClose: () => void }) {
  const box = home.items.find((i) => i.id === boxId && i.place === "room");
  if (!box) return null;
  const def = itemDef(box.key)!;
  const holds = holdsOf(box.key);
  const kept = insideOf(home.items, box.id);
  const strays = loose(home.items).filter((i) => i.id !== box.id);
  const room = holds - kept.length;
  return (
    <Sheet open onClose={onClose} title={def.name}>
      <div className="mb-3 flex items-center gap-3">
        <Slots used={kept.length} holds={holds} />
        <p className="text-ui text-dim">{room > 0 ? `${holds}칸 중 ${room}칸이 비어 있어요.` : `${holds}칸이 다 찼어요.`}</p>
      </div>
      {kept.length === 0 ? (
        <div className="rounded-xl bg-glass px-4 py-6 text-center">
          <p className="text-body text-dim">아직 비어 있어요. 방에서 물건을 누르고 ‘넣어 두기’를 고르면 여기에 들어와요.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {kept.map((item) => (
            <StoredCard key={item.id} item={item} actions={actions} />
          ))}
        </ul>
      )}
      {strays.length > 0 && (
        <section className="mt-5" aria-labelledby="box-strays">
          <h3 id="box-strays" className="text-ui font-semibold">
            어느 가구에도 들지 않은 물건 {strays.length}개
          </h3>
          <p className="mt-0.5 mb-2.5 text-aside text-dim">넣어 둔 가구가 방에 없어요. 이 {def.name}에 넣거나 방에 두세요.</p>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {strays.map((item) => (
              <StoredCard key={item.id} item={item} actions={actions} into={room > 0 ? () => void actions.act(`/items/${item.id}/store`, { into: box.id }) : undefined} />
            ))}
          </ul>
        </section>
      )}
      <p className="mt-4 text-aside text-dim">넣어 둔 화분과 어항은 꺼낼 때까지 그대로 멈춰 있어요.</p>
      <button type="button" className="btn btn-pill mt-3 h-12 w-full" onClick={() => actions.arrange(box.id)}>
        <Icon name="decorate" className="size-[18px]" />
        {josa(def.name, "을", "를")} 옮기기
      </button>
    </Sheet>
  );
}

/** 넣어 두기: 어느 수납 가구에 넣을지 고른다(빈 칸이 있는 가구가 둘 넘을 때) */
export function PutSheet({ home, itemId, actions, onClose }: { home: HomeView; itemId: string; actions: HomeActions; onClose: () => void }) {
  const item = home.items.find((i) => i.id === itemId);
  if (!item) return null;
  const def = itemDef(item.key)!;
  const boxes = boxesOf(home.items).filter((b) => b.id !== item.id);
  return (
    <Sheet open onClose={onClose} title={`${josa(def.name, "을", "를")} 어디에 넣을까요`}>
      <ul className="grid gap-2">
        {boxes.map((b) => {
          const full = b.used >= b.holds;
          return (
            <li key={b.id}>
              <button
                type="button"
                disabled={full}
                className="box-pick focus-ring"
                onClick={async () => {
                  const r = await actions.act(`/items/${item.id}/store`, { into: b.id });
                  if (r) onClose();
                }}
              >
                <ItemThumb itemKey={b.key} className="h-12 w-14 shrink-0" />
                <span className="min-w-0 flex-1 text-left">
                  <span className="block text-body font-semibold">{itemDef(b.key)!.name}</span>
                  <span className="mt-1 flex items-center gap-2 text-aside text-dim">
                    <Slots used={b.used} holds={b.holds} />
                    {full ? "다 찼어요" : `${b.holds - b.used}칸 비어 있어요`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

// ── 화분·어항 돌보기 ──────────────────────────────────────────────

function Bar({ value, label, tone }: { value: number; label: string; tone: string }) {
  return (
    <div>
      <div className="flex justify-between text-ui">
        <span className="font-semibold">{label}</span>
        <span className="text-dim">{value}%</span>
      </div>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-glass" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(3, value)}%` }} />
      </div>
    </div>
  );
}

export function CareSheet({ home, itemId, actions, onClose }: { home: HomeView; itemId: string; actions: HomeActions; onClose: () => void }) {
  const item = home.items.find((i) => i.id === itemId);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const confirm = useConfirm();
  if (!item) return null;
  const def = itemDef(item.key)!;

  if (item.plant) {
    const p = item.plant;
    const pdef = plantDef(item.key)!;
    return (
      <Sheet open onClose={onClose} title={def.name}>
        <div className="flex items-center gap-4">
          <ItemThumb itemKey={item.key} view={item} className="h-28 w-24 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className=" text-heading leading-snug">{p.wilted ? "시들었어요. 물을 주면 다시 살아나요." : stageName(item.key, p.stage)}</p>
            <p className="mt-1 text-ui text-dim">
              {p.ready
                ? `${josa(pdef.harvest, "을", "를")} 거두면 꽃잎 ${pdef.reward}개를 받아요.`
                : p.nextHours !== null
                  ? `물이 있는 동안 ${Math.ceil(p.nextHours)}시간쯤 더 자라면 다음 단계예요.`
                  : ""}
            </p>
          </div>
        </div>
        <div className="mt-4">
          <Bar value={p.water} label="흙의 물기" tone={p.water < 30 ? "bg-caution" : "bg-foreground/70"} />
          <p className="mt-2 text-aside text-dim">물은 {pdef.waterHours}시간이면 다 말라요. 방이 지저분하면 절반 속도로 자라요.</p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" disabled={!p.thirsty} onClick={() => void actions.act(`/items/${item.id}/water`)} className="btn btn-approve h-12">
            <Icon name="drop" className="size-[18px]" />
            {p.thirsty ? "물 주기" : "아직 촉촉해요"}
          </button>
          <button type="button" disabled={!p.ready} onClick={() => void actions.act(`/items/${item.id}/harvest`)} className="btn btn-raised h-12">
            <Icon name="sparkle" className="size-[18px]" />
            {pdef.harvest} 거두기
          </button>
        </div>
      </Sheet>
    );
  }

  const t = item.tank!;
  return (
    <Sheet open onClose={onClose} title={def.name}>
      <div className="flex items-center gap-4">
        <ItemThumb itemKey={item.key} view={item} className="h-24 w-28 shrink-0" />
        <div className="min-w-0 flex-1 space-y-3">
          <Bar value={t.clarity} label="물의 맑기" tone={t.clarity < 40 ? "bg-caution" : "bg-foreground/70"} />
          <p className="text-aside text-dim">
            물고기 {t.fish.length}/{t.capacity}마리. 물은 나흘이면 탁해지고, 물고기는 하루면 배고파해요.
          </p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <button type="button" disabled={!t.fish.length || t.fish.every((f) => f.hunger >= 70)} onClick={() => void actions.act(`/items/${item.id}/feed`)} className="btn btn-approve h-12 px-2 text-body">
          먹이 주기
        </button>
        <button type="button" disabled={t.clarity >= 60} onClick={() => void actions.act(`/items/${item.id}/scrub`)} className="btn btn-raised h-12 px-2 text-body">
          물 갈기
        </button>
        <button type="button" disabled={t.fish.length >= t.capacity} onClick={() => actions.openSheet({ kind: "shop", tab: "fish", tankId: item.id })} className="btn btn-raised h-12 px-2 text-body">
          물고기 들이기
        </button>
      </div>
      {t.fish.length > 0 && (
        <ul className="mt-4 divide-y divide-edge-soft rounded-xl bg-glass">
          {t.fish.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-3">
              <FishThumb species={f.species} className="h-8 w-12 shrink-0" />
              <div className="min-w-0 flex-1">
                {renaming === f.id ? (
                  <form
                    className="flex gap-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const r = await actions.act(`/fish/${f.id}`, { name }, "PATCH");
                      if (r) setRenaming(null);
                    }}
                  >
                    <input className="field h-11 py-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={8} autoFocus aria-label="물고기 이름" />
                    <button className="btn btn-approve h-11 px-3 text-ui">저장</button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="focus-ring min-h-11 min-w-11 text-left text-body font-semibold"
                    aria-label={`${f.name} 이름 바꾸기`}
                    onClick={() => (setRenaming(f.id), setName(f.name))}
                  >
                    {f.name} <Icon name="pencil" className="inline size-3.5 text-dim" />
                  </button>
                )}
                <p className="text-aside text-dim">
                  {f.sick ? "기운이 없어요. " : ""}
                  배부름 {f.hunger}%, {f.adult ? "다 자랐어요" : `${Math.round(f.grown * 100)}% 자랐어요`}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await confirm({ title: `${josa(f.name, "을", "를")} 보내 줄까요?`, detail: "어항에서 사라지고 꽃잎은 돌아오지 않아요. 되돌릴 수 없어요.", verb: "보내 주기" });
                  if (ok) void actions.act(`/fish/${f.id}`, undefined, "DELETE");
                }}
                className="focus-ring h-11 shrink-0 rounded-lg px-2.5 text-aside text-dim hover:text-reject"
              >
                보내 주기
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

// ── 가구 하나 ────────────────────────────────────────────────────

export function ItemSheet({ home, itemId, actions, onClose }: { home: HomeView; itemId: string; actions: HomeActions; onClose: () => void }) {
  const item = home.items.find((i) => i.id === itemId);
  const [text, setText] = useState(item?.engrave?.text ?? "");
  const [date, setDate] = useState(item?.engrave?.date ?? "");
  const [label, setLabel] = useState(item?.engrave?.label ?? "");
  if (!item) return null;
  const def = itemDef(item.key)!;
  return (
    <Sheet open onClose={onClose} title={def.name}>
      <div className="flex items-center gap-4">
        <ItemThumb itemKey={item.key} view={item} className="h-24 w-28 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-body text-dim">{def.blurb}</p>
          {item.tag && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-glass px-3 py-1 text-ui">
              <Icon name="tag" className="size-4 text-dim" />
              {tagLine(item.tag.from, item.tag.occasion)}
            </p>
          )}
        </div>
      </div>
      {def.engrave && (
        <form
          className="mt-4 space-y-2 rounded-xl bg-glass p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            await actions.act(`/items/${item.id}/engrave`, def.engrave === "text" ? { text } : { date, label }, "PATCH");
          }}
        >
          <p className="text-ui font-semibold">{def.engrave === "text" ? "새길 글자" : "새길 날"}</p>
          {def.engrave === "text" ? (
            <input className="field" value={text} onChange={(e) => setText(e.target.value)} maxLength={8} placeholder="둘의 이름이나 한마디(8자)" aria-label="새길 글자" />
          ) : (
            <div className="flex gap-2">
              <input type="date" className="field h-11" value={date} onChange={(e) => setDate(e.target.value)} aria-label="날짜" />
              <input className="field h-11" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={8} placeholder="이름(예: 처음 만난 날)" aria-label="날의 이름" />
            </div>
          )}
          <button type="submit" className="btn btn-raised h-11 w-full text-ui" disabled={def.engrave === "text" ? !text.trim() : !date || !label.trim()}>
            <Icon name="pencil" className="size-4" />
            새기기
          </button>
        </form>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-approve h-12" onClick={() => actions.arrange(item.id)}>
          <Icon name="decorate" className="size-[18px]" />
          옮기기
        </button>
        <button
          type="button"
          className="btn btn-raised h-12"
          onClick={async () => {
            if ((await actions.putAway(item.id)) === true) onClose();
          }}
        >
          <Icon name="box" className="size-[18px]" />
          넣어 두기
        </button>
      </div>
    </Sheet>
  );
}

// ── 설정 ─────────────────────────────────────────────────────────

/** 설정의 한 묶음: 짧은 머리말 아래 칸들 */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="px-1 text-ui font-semibold text-dim">{title}</h3>
      {children}
    </section>
  );
}

/**
 * 블라썸 설정. 묶음은 함께 살 사람(혼자일 때), 우리 블라썸, 나, 이 기기, 더, 로그인, 떠나기 차례다.
 * '우리 블라썸'과 '나'는 아래 저장 단추 하나로 함께 저장하고, '이 기기'(테마·배경 음악·알림)는 고르는 대로 바로 바뀐다.
 */
export function SettingsSheet({
  home,
  me,
  actions,
  onHome,
  onMe,
  onClose,
}: {
  home: HomeView;
  me: Me;
  actions: HomeActions;
  onHome: (h: HomeView) => void;
  onMe: (m: Me | null) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(home.name);
  const [intro, setIntro] = useState(home.intro);
  const [since, setSince] = useState(home.since ?? "");
  const [listed, setListed] = useState(home.listed ?? true);
  const [privacy, setPrivacy] = useState<Privacy>(home.privacy ?? "all");
  const [place, setPlace] = useState(home.place ?? "");
  const [outlook, setOutlook] = useState<Outlook | null>(home.outlook ?? null);
  const [meals, setMeals] = useState<MealTimes>(home.mealTimes ?? DEFAULT_MEALS);
  const [blocks, setBlocks] = useState<{ slug: string; name: string }[] | null>(null);
  const [myName, setMyName] = useState(me.name);
  const [birthday, setBirthday] = useState<string | null | undefined>(me.birthday ?? null);
  const [theme, setTheme] = useState<ThemeChoice>(themeChoice);
  const invite = useInviteShare(home);
  /** 이어 둔 다른 계정으로 들어오는 말(네이버로, Google 계정으로, 둘 다면 네이버나 Google 계정으로) */
  const linked = PROVIDERS.filter((p) => me[p]);
  const linkedBy = linked.length > 1 ? "네이버나 Google 계정으로" : linked.length ? PROVIDER_TEXT[linked[0]].by : "";
  const [saving, setSaving] = useState(false);

  async function save() {
    if (birthday === undefined) return toast.show("생일은 월과 날을 함께 골라 주세요");
    if (birthday !== null && !isBirthday(birthday)) return toast.show("없는 날짜예요. 생일을 다시 골라 주세요");
    setSaving(true);
    try {
      let r = await patch<HomeResponse>("/home", { name, intro, since: since || null, listed, privacy, place: place || null, outlook });
      if (home.mealTimes && meals.some((m, i) => m !== home.mealTimes![i])) r = await put<HomeResponse>("/home/meals", { times: meals });
      onHome(r.home);
      let next: Me | null = null;
      if (myName.trim() !== me.name) next = (await patch<{ me: Me }>("/me", { name: myName })).me;
      if (birthday !== (me.birthday ?? null)) next = (await put<{ me: Me }>("/me/birthday", { birthday })).me;
      if (next) onMe(next);
      toast.show("저장했어요");
      onClose();
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "저장하지 못했어요.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="블라썸 설정"
      footer={
        <button type="button" className="btn btn-approve h-12 w-full" disabled={saving} onClick={save}>
          {saving ? "저장하는 중" : "저장"}
        </button>
      }
    >
      <div className="space-y-6">
        {home.invite && (
          <Group title="함께 살 사람">
            <div className="rounded-xl bg-glass-raised p-4">
              <p className="text-ui text-dim">{inviteHow(me)}</p>
              <p className="tnum mt-3 text-center text-display font-semibold tracking-[0.35em]" aria-label={`초대 코드 ${home.invite.split("").join(" ")}`}>
                {home.invite}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" className="btn btn-approve h-11" onClick={() => void invite.share()}>
                  초대 보내기
                </button>
                <button type="button" className="btn btn-raised h-11" onClick={() => void actions.act("/home/invite")}>
                  코드 새로 받기
                </button>
              </div>
            </div>
          </Group>
        )}

        <Group title="우리 블라썸">
          <label className="block">
            <span className="mb-1.5 block text-ui font-semibold">블라썸 이름</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={16} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-ui font-semibold">한 줄 소개</span>
            <input className="field" value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={60} placeholder="이웃이 놀러 오면 보이는 말" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-ui font-semibold">처음 만난 날</span>
            <input className="field" type="date" value={since} max={todayKey()} onChange={(e) => setSince(e.target.value)} />
          </label>
          <fieldset>
            <legend className="mb-1.5 block text-ui font-semibold">누가 놀러 올 수 있나요</legend>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-well p-1" role="radiogroup">
              {(
                [
                  ["all", "누구나"],
                  ["neighbors", "이웃만"],
                  ["none", "우리만"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={privacy === k} onClick={() => setPrivacy(k)} className={`btn h-11 min-h-0 text-ui ${privacy === k ? "btn-raised" : "text-dim"}`}>
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-aside text-dim">
              {privacy === "all" ? "주소를 알거나 이웃 목록에서 찾은 누구나 놀러 와요." : privacy === "neighbors" ? "우리가 먼저 놀러 간 블라썸의 사람만 들어와요. 이웃 목록과 순위에는 나오지 않아요." : "아무도 놀러 올 수 없어요. 방명록도 닫혀요."}
            </p>
          </fieldset>
          {privacy === "all" && (
            <label className="flex min-h-[56px] items-center gap-3 rounded-xl bg-glass px-4">
              <span className="flex-1">
                <span className="block text-body font-semibold">이웃 목록에 보이기</span>
                <span className="block text-aside text-dim">끄면 주소를 아는 사람만 놀러 올 수 있어요</span>
              </span>
              <input type="checkbox" className="size-6 accent-[var(--foreground)]" checked={listed} onChange={(e) => setListed(e.target.checked)} />
            </label>
          )}
          {home.mealTimes && (
            <MealTimesField look="sheet" hint="이 시각마다 식탁에 둘의 밥이 차려져요. 바꾸면 다음 끼니부터 새 시각으로 차려요." value={meals} onChange={setMeals} />
          )}
          <OutlookField value={outlook} onChange={setOutlook} />
          <label className="block">
            <span className="mb-1.5 block text-ui font-semibold">창밖 날씨를 볼 동네</span>
            <select className="field" value={place} onChange={(e) => setPlace(e.target.value)}>
              <option value="">고르지 않기(맑은 하늘만)</option>
              {PLACES.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name}
                </option>
              ))}
            </select>
            <span className="mt-1.5 block text-aside text-dim">도시의 가운데 날씨를 30분마다 받아 창문에 비·눈·구름을 그려요. 정확한 위치는 받지 않아요.</span>
          </label>
          <div className="rounded-xl bg-glass p-3">
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 pl-1 text-ui font-semibold">막은 블라썸</p>
              {blocks === null && (
                <button
                  type="button"
                  className="btn btn-pill h-11 min-h-0 text-aside"
                  onClick={() =>
                    void get<{ blocks: { slug: string; name: string }[] }>("/blocks")
                      .then((r) => setBlocks(r.blocks))
                      .catch(() => setBlocks([]))
                  }
                >
                  보기
                </button>
              )}
            </div>
            {blocks !== null &&
              (blocks.length === 0 ? (
                <p className="mt-1 pl-1 text-aside text-dim">막은 블라썸이 없어요. 방명록 글의 '⋯ → 막기'로 막아요.</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {blocks.map((b) => (
                    <li key={b.slug} className="flex min-h-[44px] items-center gap-2 pl-1">
                      <span className="min-w-0 flex-1 truncate text-body">{b.name}</span>
                      <button
                        type="button"
                        className="btn btn-pill h-11 min-h-0 text-aside"
                        onClick={async () => {
                          await del(`/blocks/${b.slug}`).catch(() => undefined);
                          setBlocks((l) => l?.filter((x) => x.slug !== b.slug) ?? null);
                        }}
                      >
                        풀기
                      </button>
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        </Group>

        <Group title="나">
          <label className="block">
            <span className="mb-1.5 block text-ui font-semibold">내 이름</span>
            <input className="field" value={myName} onChange={(e) => setMyName(e.target.value)} maxLength={10} />
          </label>
          <BirthdayInput initial={me.birthday ?? null} onChange={setBirthday} />
        </Group>

        <Group title="이 기기">
          {!EMBEDDED && (
            <fieldset>
              <legend className="mb-1.5 block text-ui font-semibold">화면</legend>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-well p-1" role="radiogroup">
                {(
                  [
                    ["auto", "기기 설정대로"],
                    ["light", "낮"],
                    ["dark", "밤"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={theme === k}
                    onClick={() => {
                      setTheme(k);
                      setThemeChoice(k);
                    }}
                    className={`btn h-11 min-h-0 px-1 text-ui ${theme === k ? "btn-raised" : "text-dim"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-aside text-dim">고르는 대로 바로 바뀌고, 이 기기에만 남아요. 기기 설정대로면 우리 방은 시각에 따라 새벽·낮·노을·밤 색으로 바뀌어요.</p>
            </fieldset>
          )}
          <BgmSetting />
          <PushSetting />
        </Group>

        <Group title="더">
          <ul className="divide-y divide-edge-soft overflow-hidden rounded-xl bg-glass">
            {(
              [
                ["roomsets", "layers", "방 저장", "지금 방을 저장해 두고 계절마다 바꿔요"],
                ["widget", "phoneWidget", "홈 화면 위젯", "폰 홈 화면에 우리 방을 띄워요(아이폰은 Scriptable 앱)"],
              ] as const
            ).map(([kind, icon, label, line]) => (
              <li key={kind}>
                <button type="button" className="focus-ring flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left" onClick={() => actions.openSheet({ kind })}>
                  <Icon name={icon} className="size-5 shrink-0 text-dim" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-medium">{label}</span>
                    <span className="block text-aside text-dim">{line}</span>
                  </span>
                  <Icon name="forward" className="size-4 shrink-0 text-dim" />
                </button>
              </li>
            ))}
          </ul>
        </Group>

        <Group title="로그인">
          {me.inside ? (
            <div>
              <p className="text-body font-semibold">jarvis 밖에서 들어오기</p>
              <p className="mt-1 text-ui text-dim">
                {linkedBy
                  ? `${OUTSIDE_HOST} 에서 ${linkedBy} 들어와요.`
                  : `네이버나 Google 계정을 이으면 jarvis 없이 ${OUTSIDE_HOST} 에서도 이 블라썸으로 들어와요.`}
              </p>
              <div className="mt-3">
                <OauthLinkRows me={me} onMe={onMe} />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <OauthLinkRows me={me} onMe={onMe} />
              <div className="flex items-center justify-between gap-3">
                <p className="text-ui text-dim">{linkedBy ? `${linkedBy} 들어왔어요` : ""}</p>
                <button
                  type="button"
                  className="btn btn-pill h-11 min-h-0 text-ui"
                  onClick={async () => {
                    await post("/auth/logout");
                    // 화면을 먼저 현관으로 바꾸지 않고 바로 첫 주소를 연다(현관 조각을 받다가 떠나면 사파리가 받기를 끊으며 오류를 낸다)
                    location.replace("/");
                  }}
                >
                  <Icon name="logout" className="size-4" />
                  로그아웃
                </button>
              </div>
            </div>
          )}
        </Group>

        {home.members.length === 2 && (
          <section className="border-t border-edge pt-5">
            <button type="button" className="btn btn-refuse h-11 w-full text-ui" onClick={() => actions.openSheet({ kind: "leave" })}>
              <Icon name="door" className="size-4" />
              블라썸 떠나기
            </button>
            <p className="mt-1.5 text-center text-aside text-dim">방과 물건은 남는 사람에게 남아요. 떠나기 전에 한 번 더 물어요.</p>
          </section>
        )}
      </div>
    </Sheet>
  );
}

// ── 꽃잎 내역 ────────────────────────────────────────────────────

export function LedgerSheet({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<LedgerRow[] | null>(null);
  useEffect(() => {
    get<{ rows: LedgerRow[] }>("/ledger")
      .then((r) => setRows(r.rows))
      .catch(() => setRows([]));
  }, []);
  return (
    <Sheet open onClose={onClose} title="꽃잎 내역">
      <p className="mb-3 text-ui text-dim">꽃잎은 둘이 함께 써요. 매일 들어오기, 일기, 청소, 물 주기, 이웃 방명록으로 모여요.</p>
      {rows === null ? (
        <p className="py-6 text-center text-dim">불러오는 중</p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-dim">아직 내역이 없어요</p>
      ) : (
        <ul className="divide-y divide-edge-soft">
          {rows.map((r, i) => (
            <li key={i} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-body">{r.reason}</p>
                <p className="text-meta text-dim">
                  {r.by ? `${r.by}, ` : ""}
                  {stamp(r.at)}
                </p>
              </div>
              <span className={`text-body font-semibold tabular-nums ${r.delta >= 0 ? "text-foreground" : "text-dim"}`}>{r.delta >= 0 ? `+${r.delta}` : r.delta}</span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

// ── 처음 들어온 사람의 이름 ──────────────────────────────────────

export function NameSheet({ home, onSaved, onMe }: { home: HomeView; onSaved: () => void; onMe: (m: Me | null) => void }) {
  const toast = useToast();
  // 둥지를 처음 지은 사람(혼자 사는 동안)만 둥지 이름도 정한다.
  const first = home.members.length === 1;
  const [name, setName] = useState("");
  const [homeName, setHomeName] = useState(UNSET_HOME_NAMES.includes(home.name) ? "" : home.name);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const m = await patch<{ me: Me }>("/me", { name });
      if (first && homeName.trim() && homeName.trim() !== home.name) await patch<HomeResponse>("/home", { name: homeName });
      // 이름표(둥지의 사람들)와 둥지 이름을 다시 읽는다.
      onSaved();
      onMe(m.me);
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "저장하지 못했어요.");
      setSaving(false);
    }
  }

  return (
    <Sheet open onClose={() => undefined} title="블라썸에 처음 왔어요">
      <form onSubmit={save} className="space-y-4">
        <p className="text-body text-dim">
          {first ? "둘이 함께 쓸 블라썸을 만들었어요. 이웃에게 보일 이름을 정해 주세요." : `${home.name}에 들어왔어요. 블라썸에서 불릴 이름을 정해 주세요.`}
        </p>
        <label className="block">
          <span className="mb-1.5 block text-ui font-semibold">내 이름</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={10} required autoFocus />
        </label>
        {first && (
          <label className="block">
            <span className="mb-1.5 block text-ui font-semibold">블라썸 이름</span>
            <input className="field" value={homeName} onChange={(e) => setHomeName(e.target.value)} maxLength={16} placeholder={UNSET_HOME_NAMES[0]} />
          </label>
        )}
        <button className="btn btn-approve h-12 w-full" disabled={saving || !name.trim()}>
          {saving ? "저장하는 중" : "들어가기"}
        </button>
      </form>
    </Sheet>
  );
}
