import { useEffect, useRef, useState } from "react";
import { FISH, ITEMS, itemDef, plantDef, THEMES, type ItemDef, type ItemGroup } from "../../shared/catalog";
import type { HomeResponse, HomeView, LedgerRow, Me, Privacy } from "../../shared/api";
import { PLACES } from "../../shared/places";
import { sellPrice } from "../../shared/rules";
import { goodOf, monthDay, monthOf, onSale, seasonDef, seasonGoods, seasonLastDay, tagLine } from "../../shared/goods";
import { ApiError, del, get, patch, post } from "../lib/api";
import { josa } from "../lib/josa";
import { OUTSIDE, OUTSIDE_HOST } from "../lib/site";
import { stamp } from "../lib/time";
import { useToast } from "../lib/toast";
import { FishThumb, ItemThumb, ThemeThumb } from "../room/Thumb";
import { Feathers, Icon, Price as Cost, Stars } from "../ui/icons";
import { BirthdayField, GiftNote, GoodThumb, WishButton, buyGood } from "./more";
import { OauthLinkRows } from "./oauth-link";
import { PROVIDERS, PROVIDER_TEXT } from "../../shared/oauth";
import { useConfirm } from "../ui/confirm";
import { Sheet } from "../ui/sheet";
import { stageName, type HomeActions } from "./Home";

export type ShopTab = ItemGroup | "season" | "rug" | "plant" | "tank" | "fish" | "wall" | "theme";
const SHOP_TABS: [ShopTab, string][] = [
  ["season", "이달의 것"],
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
  // 시즌 것은 '이달의 것' 칸에만, 장수·기념일·집들이 것은 상점에 없다
  if (d.limited || d.peddler || d.season || tab === "season") return false;
  if (tab === "rug") return d.kind === "floor" && Boolean(d.under);
  if (tab === "plant" || tab === "tank" || tab === "wall") return d.kind === tab;
  return d.kind === "floor" && !d.under && (d.group ?? "furniture") === tab;
}

function Price({ n, coins }: { n: number; coins: number }) {
  return <Feathers n={n} className={`text-ui font-semibold ${coins < n ? "text-dim" : ""}`} />;
}

// ── 상점 ─────────────────────────────────────────────────────────

export function ShopSheet({ home, actions, initialTab, tankId, onClose }: { home: HomeView; actions: HomeActions; initialTab?: ShopTab; tankId?: string; onClose: () => void }) {
  const season = seasonDef(monthOf(Date.now()));
  const seasonKeys = seasonGoods(monthOf(Date.now())).filter((k) => onSale(k, Date.now()));
  const [tab, setTab] = useState<ShopTab>(initialTab ?? (seasonKeys.length ? "season" : "furniture"));
  const [gift, setGift] = useState<string | null>(null);
  const stars = home.stars ?? 0;
  const partner = home.members.length > 1;
  const tabsRef = useRef<HTMLDivElement>(null);
  // 칸이 열 개라 줄이 옆으로 넘어간다: 고른 칸(처음 열 때의 물고기 칸 같은)이 늘 보이게
  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [tab]);
  const coins = home.coins ?? 0;
  const tanks = home.items.filter((i) => i.place === "room" && i.tank);
  const [tank, setTank] = useState<string | undefined>(tankId ?? tanks[0]?.id);
  const list: ItemDef[] = ITEMS.filter((i) => onShelf(i, tab));

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span className="flex items-center gap-3">
          상점 <Feathers n={coins} className="text-field font-semibold" /> <Stars n={stars} className="text-field font-semibold" />
        </span>
      }
    >
      <div ref={tabsRef} className="scroll-row -mx-5 mb-3 flex gap-1.5 overflow-x-auto px-5 pb-1" role="tablist" aria-label="상점 칸">
        {SHOP_TABS.filter(([t]) => t !== "season" || seasonKeys.length).map(([t, name]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`focus-ring h-11 shrink-0 rounded-full border px-4 text-ui ${tab === t ? "border-edge bg-glass-raised font-medium text-foreground" : "border-transparent text-dim hover:text-foreground"}`}>
            {name}
          </button>
        ))}
      </div>

      {tab !== "fish" && tab !== "theme" && tab !== "season" && (
        <p className="mb-3 text-aside text-dim">산 물건은 방의 빈자리에 놓이고, 바로 옮길 수 있어요. 방이 꽉 차면 창고로 가요. ‘놓아 보기’로 사기 전에 방에 둬 볼 수 있어요.</p>
      )}

      {tab === "season" ? (
        <>
          <p className="mb-3 text-ui">
            <b className="font-semibold">{season ? `${monthOf(Date.now())}월 · ${season.name}` : "이달의 것"}</b>
            <span className="text-dim"> · {monthDay(seasonLastDay(Date.now()))}까지만 팔아요. 별로 사요.</span>
          </p>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {seasonKeys.map((k) => {
              const g = goodOf(k)!;
              const isItem = g.type === "item";
              return (
                <li key={k} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
                  <GoodThumb k={k} className="h-20 w-full" />
                  <p className="mt-1 text-body leading-tight font-semibold">{g.name}</p>
                  <p className="mt-0.5 text-aside leading-snug text-dim">{g.blurb}</p>
                  <Cost feathers={g.feathers} stars={g.stars} className={`text-ui font-semibold ${stars < g.stars ? "text-dim" : ""}`} />
                  <button
                    type="button"
                    disabled={stars < g.stars}
                    onClick={async () => {
                      if (isItem) {
                        const r = await actions.act("/shop/item", { key: k });
                        if (r?.added?.place === "room") actions.arrange(r.added.id);
                      } else if (await buyGood(actions, k)) actions.say(`${josa(g.name, "을", "를")} 샀어요. 옷장에서 입어요`);
                    }}
                    className="btn btn-approve mt-2 h-11 w-full text-ui"
                  >
                    {stars < g.stars ? "별이 모자라요" : "사기"}
                  </button>
                  <div className="mt-1.5 flex w-full items-center gap-1">
                    {isItem && (
                      <button type="button" className="btn btn-pill h-10 min-h-0 flex-1 px-1 text-aside" onClick={() => actions.tryItem(k)}>
                        <Icon name="eye" className="size-4" />
                        놓아 보기
                      </button>
                    )}
                    {partner && (
                      <button type="button" disabled={stars < g.stars} className="btn btn-pill h-10 min-h-0 flex-1 px-1 text-aside" onClick={() => setGift(k)}>
                        <Icon name="gift" className="size-4" />
                        선물
                      </button>
                    )}
                    <WishButton k={k} className="size-10" />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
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
                  <button key={t.id} type="button" onClick={() => setTank(t.id)} className={`h-10 rounded-full px-3 text-ui ${tank === t.id ? "bg-glass-raised font-semibold" : "bg-glass"}`}>
                    {itemDef(t.key)?.name} {t.tank!.fish.length}/{t.tank!.capacity}
                  </button>
                ))}
              </div>
            )}
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {FISH.map((f) => {
                const target = tanks.find((t) => t.id === tank) ?? tanks[0];
                const roomy = target.tank!.fish.length < target.tank!.capacity;
                return (
                  <li key={f.key} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
                    <FishThumb species={f.key} className="h-12 w-20" />
                    <p className="mt-1 text-body font-semibold">{f.name}</p>
                    <Price n={f.price} coins={coins} />
                    <button type="button" disabled={coins < f.price || !roomy} onClick={() => void actions.act("/shop/fish", { species: f.key, tankId: target.id })} className="btn btn-approve mt-2 h-10 min-h-0 w-full text-ui">
                      {!roomy ? "어항이 꽉 찼어요" : coins < f.price ? "깃털이 모자라요" : "들이기"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )
      ) : tab === "theme" ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {THEMES.map((t) => {
            const owned = home.themes?.includes(t.key);
            const using = home.wallpaper === t.key || home.floor === t.key;
            return (
              <li key={t.key} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
                <ThemeThumb themeKey={t.key} className="size-16 rounded-lg" />
                <p className="mt-1 text-body font-semibold">{t.name}</p>
                <p className="text-aside text-dim">{t.kind === "wallpaper" ? "벽지" : "바닥"}</p>
                {owned ? <p className="text-aside text-dim">가진 것</p> : <Price n={t.price} coins={coins} />}
                <button type="button" disabled={using || (!owned && coins < t.price)} onClick={() => void actions.act("/shop/theme", { key: t.key })} className="btn btn-approve mt-2 h-10 min-h-0 w-full text-ui">
                  {using ? "쓰는 중" : owned ? "바르기" : coins < t.price ? "깃털이 모자라요" : "사서 바르기"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {list.map((d) => (
            <li key={d.key} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
              <ItemThumb itemKey={d.key} className="h-20 w-full" />
              <p className="mt-1 text-body leading-tight font-semibold">{d.name}</p>
              <p className="mt-0.5 text-aside leading-snug text-dim">{d.blurb}</p>
              {d.stars ? <Stars n={d.stars} className={`text-ui font-semibold ${stars < d.stars ? "text-dim" : ""}`} /> : <Price n={d.price} coins={coins} />}
              <button type="button" disabled={d.stars ? stars < d.stars : coins < d.price} onClick={async () => {
                  const r = await actions.act("/shop/item", { key: d.key });
                  if (r?.added?.place === "room") actions.arrange(r.added.id);
                }} className="btn btn-approve mt-2 h-11 w-full text-ui">
                {d.stars ? (stars < d.stars ? "별이 모자라요" : "사기") : coins < d.price ? "깃털이 모자라요" : "사기"}
              </button>
              <div className="mt-1.5 flex w-full items-center gap-1">
                <button type="button" className="btn btn-pill h-10 min-h-0 flex-1 px-1 text-aside" onClick={() => actions.tryItem(d.key)}>
                  <Icon name="eye" className="size-4" />
                  놓아 보기
                </button>
                {partner && (
                  <button type="button" disabled={d.stars ? stars < d.stars : coins < d.price} className="btn btn-pill h-10 min-h-0 flex-1 px-1 text-aside" aria-label={`${d.name} 선물하기`} onClick={() => setGift(d.key)}>
                    <Icon name="gift" className="size-4" />
                    선물
                  </button>
                )}
                <WishButton k={d.key} className="size-10" />
              </div>
            </li>
          ))}
        </ul>
      )}
      {gift && <GiftNote k={gift} home={home} actions={actions} onClose={() => setGift(null)} onSent={onClose} />}
    </Sheet>
  );
}

// ── 창고 ─────────────────────────────────────────────────────────

export function StorageSheet({ home, actions, onClose }: { home: HomeView; actions: HomeActions; onClose: () => void }) {
  const stored = home.items.filter((i) => i.place === "storage");
  const confirm = useConfirm();

  return (
    <Sheet open onClose={onClose} title={`창고 ${stored.length}개`}>
      <p className="mb-3 text-ui text-dim">안 쓰는 물건을 넣어 두는 곳이에요. 칸 제한이 없어 다 간직할 수 있어요. 창고에 든 화분과 어항은 꺼낼 때까지 그대로 멈춰 있어요.</p>
      {stored.length === 0 ? (
        <p className="rounded-xl bg-glass px-4 py-6 text-center text-body text-dim">창고가 비어 있어요.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {stored.map((item) => {
            const def = itemDef(item.key)!;
            const fish = item.tank?.fish.length ?? 0;
            const refund = def.stars ? 0 : sellPrice(def.price);
            return (
              <li key={item.id} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
                <ItemThumb itemKey={item.key} view={item} className="h-16 w-full" />
                <p className="mt-1 text-body leading-tight font-semibold">{def.name}</p>
                {item.tag && <p className="text-meta text-dim">{tagLine(item.tag.from, item.tag.occasion)}</p>}
                {fish > 0 && <p className="text-meta text-dim">물고기 {fish}마리와 함께</p>}
                <button
                  type="button"
                  onClick={async () => {
                    const r = await actions.act(`/items/${item.id}/place`);
                    if (r) actions.arrange(item.id);
                  }}
                  className="btn btn-approve mt-2 h-11 w-full text-ui"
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
                      detail: `${refund ? `깃털 ${refund}개를 받고` : "깃털 없이"} 창고에서 사라져요.${item.tag ? " 꼬리표도 함께 사라져요." : ""}${fish > 0 ? ` 안의 물고기 ${fish}마리도 보내요.` : ""} 되돌릴 수 없어요.`,
                      verb: "팔기",
                    });
                    if (ok) void actions.act(`/items/${item.id}/sell`);
                  }}
                  className="btn btn-pill mt-1.5 h-11 w-full text-ui"
                >
                  팔기 <Feathers n={refund} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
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
                ? `${josa(pdef.harvest, "을", "를")} 거두면 깃털 ${pdef.reward}개를 받아요.`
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
                  const ok = await confirm({ title: `${josa(f.name, "을", "를")} 보내 줄까요?`, detail: "어항에서 사라지고 깃털은 돌아오지 않아요. 되돌릴 수 없어요.", verb: "보내 주기" });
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
            const r = await actions.act(`/items/${item.id}/store`);
            if (r) onClose();
          }}
        >
          <Icon name="box" className="size-[18px]" />
          창고에 넣기
        </button>
      </div>
    </Sheet>
  );
}

// ── 설정 ─────────────────────────────────────────────────────────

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
  const [blocks, setBlocks] = useState<{ slug: string; name: string }[] | null>(null);
  const [myName, setMyName] = useState(me.name);
  /** 이어 둔 다른 계정으로 들어오는 말(네이버로, Google 계정으로, 둘 다면 네이버나 Google 계정으로) */
  const linked = PROVIDERS.filter((p) => me[p]);
  const linkedBy = linked.length > 1 ? "네이버나 Google 계정으로" : linked.length ? PROVIDER_TEXT[linked[0]].by : "";
  const [saving, setSaving] = useState(false);
  const link = home.invite ? `${OUTSIDE}/signup?invite=${home.invite}` : "";

  async function save() {
    setSaving(true);
    try {
      const r = await patch<HomeResponse>("/home", { name, intro, since: since || null, listed, privacy, place: place || null });
      onHome(r.home);
      if (myName.trim() !== me.name) {
        const m = await patch<{ me: Me }>("/me", { name: myName });
        onMe(m.me);
      }
      toast.show("저장했어요");
      onClose();
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "저장하지 못했어요.");
    } finally {
      setSaving(false);
    }
  }

  async function share() {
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

  return (
    <Sheet
      open
      onClose={onClose}
      title="둥지 설정"
      footer={
        <button type="button" className="btn btn-approve h-12 w-full" disabled={saving} onClick={save}>
          {saving ? "저장하는 중" : "저장"}
        </button>
      }
    >
      <div className="space-y-4">
        {home.invite && (
          <div className="rounded-xl bg-glass-raised p-4">
            <p className="text-body font-semibold">함께 살 사람을 불러요</p>
            <p className="mt-1 text-ui text-dim">
              {me.via === "jarvis"
                ? "상대가 jarvis 의 블라썸 화면을 열면 이 둥지로 바로 들어와요. jarvis 밖의 사람은 가입할 때 이 코드를 적으면 돼요."
                : "상대가 가입할 때 \u2018초대받았어요\u2019를 고르고 이 코드를 적으면 같은 둥지에 들어와요."}
            </p>
            <p className="mt-3 text-center text-display font-semibold tracking-[0.35em]" aria-label={`초대 코드 ${home.invite.split("").join(" ")}`}>
              {home.invite}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-approve h-11" onClick={share}>
                초대 보내기
              </button>
              <button type="button" className="btn btn-raised h-11" onClick={() => void actions.act("/home/invite")}>
                코드 새로 받기
              </button>
            </div>
          </div>
        )}
        <label className="block">
          <span className="mb-1.5 block text-ui font-semibold">둥지 이름</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={16} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-ui font-semibold">한 줄 소개</span>
          <input className="field" value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={60} placeholder="이웃이 놀러 오면 보이는 말" />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-ui font-semibold">처음 만난 날</span>
          <input className="field" type="date" value={since} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setSince(e.target.value)} />
        </label>
        <label className="flex min-h-[52px] items-center gap-3 rounded-xl bg-glass px-4">
          <span className="flex-1">
            <span className="block text-body font-semibold">이웃 목록에 보이기</span>
            <span className="block text-aside text-dim">끄면 주소를 아는 사람만 놀러 올 수 있어요</span>
          </span>
          <input type="checkbox" className="size-6 accent-[var(--foreground)]" checked={listed} onChange={(e) => setListed(e.target.checked)} />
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
              <button key={k} type="button" role="radio" aria-checked={privacy === k} onClick={() => setPrivacy(k)} className={`btn h-10 min-h-0 text-ui ${privacy === k ? "btn-raised" : "text-dim"}`}>
                {label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-aside text-dim">
            {privacy === "all" ? "주소를 알거나 이웃 목록에서 찾은 누구나 놀러 와요." : privacy === "neighbors" ? "우리가 먼저 놀러 간 둥지의 사람만 들어와요. 이웃 목록과 순위에는 나오지 않아요." : "아무도 놀러 올 수 없어요. 방명록도 닫혀요."}
          </p>
        </fieldset>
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
            <p className="min-w-0 flex-1 text-ui font-semibold">막은 둥지</p>
            {blocks === null && (
              <button
                type="button"
                className="btn btn-pill h-9 min-h-0 text-aside"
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
          {blocks !== null && (blocks.length === 0 ? <p className="mt-1 text-aside text-dim">막은 둥지가 없어요. 방명록 글의 '막기'로 막아요.</p> : (
            <ul className="mt-2 space-y-1">
              {blocks.map((b) => (
                <li key={b.slug} className="flex min-h-[44px] items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-body">{b.name}</span>
                  <button
                    type="button"
                    className="btn btn-pill h-9 min-h-0 text-aside"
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
        <label className="block">
          <span className="mb-1.5 block text-ui font-semibold">내 이름</span>
          <input className="field" value={myName} onChange={(e) => setMyName(e.target.value)} maxLength={10} />
        </label>
        <BirthdayField me={me} onMe={(m) => onMe(m)} />
        {home.members.length === 2 && (
          <button type="button" className="btn btn-soft h-11 w-full text-ui" onClick={() => actions.openSheet({ kind: "leave" })}>
            <Icon name="door" className="size-4" />
            둥지 떠나기
          </button>
        )}
        {me.inside ? (
          <div className="border-t border-edge pt-4">
            <p className="text-body font-semibold">jarvis 밖에서 들어오기</p>
            <p className="mt-1 text-ui text-dim">
              {me.hasLogin
                ? `${OUTSIDE_HOST} 에서 아이디 ${me.login} 로 들어와요. 비밀번호를 잊었으면 여기서 다시 정해요.`
                : linkedBy
                  ? `${OUTSIDE_HOST} 에서 ${linkedBy} 들어와요. 아이디와 비밀번호도 정할 수 있어요.`
                  : `네이버·Google 을 잇거나 아이디와 비밀번호를 정하면 jarvis 없이 ${OUTSIDE_HOST} 에서도 이 둥지로 들어와요.`}
            </p>
            <div className="mt-3 space-y-2">
              <OauthLinkRows me={me} onMe={onMe} />
              <button type="button" className="btn btn-raised h-11 w-full" onClick={() => actions.openSheet({ kind: "outside" })}>
                {me.hasLogin ? "아이디·비밀번호 다시 정하기" : "아이디·비밀번호 정하기"}
              </button>
            </div>
          </div>
        ) : (
        <div className="space-y-3 border-t border-edge pt-4">
        <OauthLinkRows me={me} onMe={onMe} />
        <div className="flex items-center justify-between gap-3">
          <p className="text-ui text-dim">{me.hasLogin ? `아이디 ${me.login}` : linkedBy ? `${linkedBy} 들어왔어요` : `아이디 ${me.login}`}</p>
          <button
            type="button"
            className="btn btn-pill h-10 min-h-0 text-ui"
            onClick={async () => {
              await post("/auth/logout");
              onMe(null);
              location.href = "/";
            }}
          >
            <Icon name="logout" className="size-4" />
            나가기
          </button>
        </div>
        </div>
        )}
      </div>
    </Sheet>
  );
}

// ── 깃털 내역 ────────────────────────────────────────────────────

export function LedgerSheet({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<LedgerRow[] | null>(null);
  useEffect(() => {
    get<{ rows: LedgerRow[] }>("/ledger")
      .then((r) => setRows(r.rows))
      .catch(() => setRows([]));
  }, []);
  return (
    <Sheet open onClose={onClose} title="깃털 내역">
      <p className="mb-3 text-ui text-dim">깃털은 둘이 함께 써요. 매일 들어오기, 일기, 청소, 물 주기, 이웃 방명록으로 모여요.</p>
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
  const [homeName, setHomeName] = useState(home.name === "우리 둥지" ? "" : home.name);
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
          {first ? "둘이 함께 쓸 둥지를 지었어요. 이웃에게 보일 이름을 정해 주세요." : `${home.name}에 들어왔어요. 둥지에서 불릴 이름을 정해 주세요.`}
        </p>
        <label className="block">
          <span className="mb-1.5 block text-ui font-semibold">내 이름</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={10} required autoFocus />
        </label>
        {first && (
          <label className="block">
            <span className="mb-1.5 block text-ui font-semibold">둥지 이름</span>
            <input className="field" value={homeName} onChange={(e) => setHomeName(e.target.value)} maxLength={16} placeholder="우리 둥지" />
          </label>
        )}
        <button className="btn btn-approve h-12 w-full" disabled={saving || !name.trim()}>
          {saving ? "저장하는 중" : "들어가기"}
        </button>
      </form>
    </Sheet>
  );
}
