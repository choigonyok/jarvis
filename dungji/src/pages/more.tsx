// 볼 사람·갖고 싶은 것·사는 길·남는 것의 판들: 찜, 별, 포장 선물 풀기, 살펴보기, 시즌 패스, 방 저장, 날씨 장수,
// 함께 키우는 동물, 몸짓·네컷 꾸밈 사기, 위젯, 생일. 둥지(Home.tsx)가 연다.

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { itemDef } from "../../shared/catalog";
import type { HomeView, RoomSet, StarsView, WidgetView, Wishes } from "../../shared/api";
import {
  goodOf,
  MAX_PETS,
  monthDay,
  monthOf,
  motionDef,
  PASS_FREE,
  PASS_LEVEL_XP,
  PASS_LEVELS,
  PASS_PREMIUM,
  PASS_STARS,
  passSlot,
  PET_WEARS,
  PETS,
  seasonDef,
  seasonGoods,
  seasonLastDay,
  type Good,
  type PassReward,
} from "../../shared/goods";
import { wearDef, type Look } from "../../shared/look";
import { ApiError, del, get, post, put } from "../lib/api";
import { josa } from "../lib/josa";
import { starsShown } from "../lib/stars";
import { useToast } from "../lib/toast";
import { ItemThumb } from "../room/Thumb";
import { Feathers, Icon, Price, Stars } from "../ui/icons";
import { useConfirm } from "../ui/confirm";
import { Sheet } from "../ui/sheet";
import type { HomeActions } from "./Home";
import { Portrait } from "./nest-sheets";

// ── 찜 ──────────────────────────────────────────────────────────

const wish = { mine: new Set<string>(), partner: [] as string[], partnerName: null as string | null, loaded: false, v: 0 };
const wishListeners = new Set<() => void>();
function setWishes(w: Wishes) {
  Object.assign(wish, { mine: new Set(w.mine), partner: w.partner, partnerName: w.partnerName, loaded: true, v: wish.v + 1 });
  for (const l of wishListeners) l();
}
export async function loadWishes() {
  const r = await get<{ wishes: Wishes }>("/wishes");
  setWishes(r.wishes);
}

/** 찜 목록(이 화면 전체가 같이 본다) */
export function useWishes() {
  useSyncExternalStore(
    (cb) => {
      wishListeners.add(cb);
      return () => wishListeners.delete(cb);
    },
    () => wish.v,
  );
  useEffect(() => {
    if (!wish.loaded) void loadWishes().catch(() => undefined);
  }, []);
  return wish;
}

export function WishButton({ k, className = "" }: { k: string; className?: string }) {
  const w = useWishes();
  const toast = useToast();
  const on = w.mine.has(k);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "찜 빼기" : "찜하기"}
      className={`focus-ring grid size-11 shrink-0 place-items-center rounded-full ${on ? "text-partner" : "text-dim"} ${className}`}
      onClick={async () => {
        try {
          const r = on ? await del<{ wishes: Wishes }>(`/wishes/${k}`) : await put<{ wishes: Wishes }>(`/wishes/${k}`);
          setWishes(r.wishes);
          toast.show(on ? "찜에서 뺐어요" : `찜했어요${w.partnerName ? `. ${w.partnerName}님에게 보여요` : ""}`);
        } catch (e) {
          toast.show(e instanceof ApiError ? e.message : "찜하지 못했어요.");
        }
      }}
    >
      <Icon name="heart" className={`size-5 ${on ? "fill-current" : ""}`} />
    </button>
  );
}

// ── 살 것 하나 ──────────────────────────────────────────────────

/** 상점에 늘 있지 않은 까닭 한 줄 */
export function limitedLine(g: Good) {
  if (g.limited === "season") return `${g.season}월에만 팔아요`;
  if (g.limited === "peddler") return "비·눈 오는 날 장수만 팔아요";
  if (g.limited === "anniversary") return "기념일에 블라썸이 주는 것";
  if (g.limited === "prize") return "주제 집들이 상";
  return null;
}

/** 살 것의 그림: 물건은 물건 그림, 옷·캐릭터는 그 옷을 입은 사람, 나머지는 아이콘 */
export function GoodThumb({ k, className = "h-16 w-16" }: { k: string; className?: string }) {
  const g = goodOf(k);
  if (!g) return null;
  if (g.type === "item") return <ItemThumb itemKey={k} className={className} />;
  if (g.type === "wear") {
    const def = wearDef(k)!;
    const look: Look = { char: "char_bear", hood: "hood_bear", color: "color_cream", hat: null, glasses: null, outfits: { day: null, night: null, rain: null, snow: null } };
    if (def.slot === "char") look.char = k;
    if (def.slot === "color") look.color = k;
    if (def.slot === "hat") look.hat = k;
    if (def.slot === "cape") look.cape = k;
    return <Portrait look={look} outfit={def.slot === "outfit" ? k : null} className={className} />;
  }
  const icon = g.type === "motion" ? "together" : g.type === "booth" ? "booth" : "paw";
  return (
    <span className={`grid place-items-center rounded-xl bg-well ${className}`}>
      <Icon name={icon} className="size-7 text-dim" />
    </span>
  );
}

/** 사기: 물건은 방(또는 창고)으로, 옷은 옷장으로, 몸짓·꾸밈은 둥지에. 상대에게면 포장 상자로. */
export async function buyGood(actions: HomeActions, key: string, forWho: "me" | "partner" = "me", note = "") {
  const g = goodOf(key);
  if (!g) return false;
  if (g.type === "item") return Boolean(await actions.act("/shop/item", { key, for: forWho, note }));
  if (g.type === "wear") {
    try {
      await post("/shop/wear", { key, for: forWho, note });
      await actions.reload();
      return true;
    } catch (e) {
      actions.say(e instanceof ApiError ? e.message : "사지 못했어요.");
      return false;
    }
  }
  return Boolean(await actions.act("/shop/unlock", { key, for: forWho, note }));
}

function Wallet({ home }: { home: HomeView }) {
  return (
    <span className="flex items-center gap-3 text-ui">
      <Feathers n={home.coins ?? 0} className="font-semibold" />
      {starsShown(home) && <Stars n={home.stars ?? 0} className="font-semibold" />}
    </span>
  );
}

function canAfford(home: HomeView, g: Pick<Good, "feathers" | "stars">) {
  return g.stars ? (home.stars ?? 0) >= g.stars : (home.coins ?? 0) >= g.feathers;
}

// ── 별 ──────────────────────────────────────────────────────────

export function StarsSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [view, setView] = useState<StarsView | null>(null);
  useEffect(() => {
    get<{ stars: StarsView }>("/stars")
      .then((r) => setView(r.stars))
      .catch(() => toast.show("별을 불러오지 못했어요."));
  }, [toast]);
  return (
    <Sheet open onClose={onClose} title="별">
      {!view ? (
        <p className="py-10 text-center text-body text-dim">별을 세는 중</p>
      ) : (
        <>
          <div className="flex items-center justify-between rounded-xl bg-glass px-4 py-4">
            <span className="text-body">내 별</span>
            <Stars n={view.stars} className="text-heading font-semibold" />
          </div>
          <p className="mt-3 text-aside text-dim">별은 그때만·우리만 가질 수 있는 것에 써요: 시즌 물건과 옷, 날씨 장수의 물건, 짝 옷, 커플 몸짓, 각인 물건, 시즌 패스. 깃털로 사는 것은 별로 사지 않아요.</p>
          <ul className="mt-4 grid grid-cols-3 gap-2">
            {view.packs.map((p) => (
              <li key={p.key} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
                <Stars n={p.stars} className="text-title font-semibold" />
                <span className="tnum mt-1 text-aside text-dim">{p.won.toLocaleString("ko-KR")}원</span>
                <button
                  type="button"
                  disabled={!view.payments}
                  className="btn btn-approve mt-2 h-11 min-h-0 w-full text-ui"
                  onClick={async () => {
                    try {
                      await post("/stars/charge", { pack: p.key });
                    } catch (e) {
                      toast.show(e instanceof ApiError ? e.message : "충전하지 못했어요.");
                    }
                  }}
                >
                  충전
                </button>
              </li>
            ))}
          </ul>
          {!view.payments && <p className="mt-2 text-aside text-dim">별 충전은 결제를 붙이는 대로 열려요.</p>}
          {view.history.length > 0 && (
            <>
              <h3 className="mt-5 mb-2 text-ui font-semibold">별 내역</h3>
              <ul className="divide-y divide-edge-soft rounded-xl bg-glass">
                {view.history.map((h, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-3 py-2.5 text-ui">
                    <span className="min-w-0 flex-1 truncate">{h.reason}</span>
                    <span className={`tnum shrink-0 font-semibold ${h.delta < 0 ? "text-dim" : ""}`}>
                      {h.delta > 0 ? "+" : ""}
                      {h.delta}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

// ── 찜한 것 ─────────────────────────────────────────────────────

export function WishSheet({ home, actions, onClose }: { home: HomeView; actions: HomeActions; onClose: () => void }) {
  const w = useWishes();
  const [tab, setTab] = useState<"mine" | "partner">(w.partner.length ? "partner" : "mine");
  const [gift, setGift] = useState<string | null>(null);
  const list = tab === "mine" ? [...w.mine] : w.partner;
  return (
    <Sheet open onClose={onClose} title={<span className="flex items-center justify-between gap-3">찜 <Wallet home={home} /></span>}>
      <div className="mb-3 flex gap-1 rounded-xl bg-well p-1" role="tablist" aria-label="누구의 찜">
        {(
          [
            ["mine", "내 찜"],
            ["partner", w.partnerName ? `${w.partnerName}님의 찜` : "상대의 찜"],
          ] as const
        ).map(([k, name]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`btn h-11 min-h-0 flex-1 text-ui ${tab === k ? "btn-raised" : "text-dim"}`}>
            {name}
          </button>
        ))}
      </div>
      {tab === "partner" && w.partnerName && <p className="mb-3 text-aside text-dim">{w.partnerName}님이 갖고 싶어 하는 것이에요. 선물하면 포장 상자로 방에 놓이고, {w.partnerName}님이 풀어요.</p>}
      {tab === "mine" && <p className="mb-3 text-aside text-dim">상점·이웃 방·집들이에서 하트를 누르면 여기에 모여요. 상대에게도 보이고, 기념일·생일 사흘 전에 상대에게 알려 줘요.</p>}
      {list.length === 0 ? (
        tab === "mine" ? (
          <div className="rounded-xl bg-glass px-4 py-6 text-center">
            <p className="text-body text-dim">아직 찜한 것이 없어요. 상점에서 마음에 드는 것의 하트를 눌러 모아요.</p>
            <button type="button" className="btn btn-approve mt-3 h-11 px-5 text-ui" onClick={() => actions.openSheet({ kind: "shop" })}>
              상점 둘러보기
            </button>
          </div>
        ) : (
          <p className="rounded-xl bg-glass px-4 py-6 text-center text-body text-dim">{w.partnerName ? `${w.partnerName}님은 아직 찜한 것이 없어요.` : "아직 함께 사는 사람이 없어요."}</p>
        )
      ) : (
        <ul className="space-y-2">
          {list.map((k) => {
            const g = goodOf(k);
            if (!g) return null;
            const limited = limitedLine(g);
            return (
              <li key={k} className="flex items-center gap-3 rounded-xl bg-glass p-3">
                <GoodThumb k={k} className="h-14 w-14 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-body leading-tight font-semibold">{g.name}</p>
                  <p className="mt-0.5 text-aside text-dim">{limited ?? g.blurb}</p>
                  {!g.limited || g.limited === "season" ? <Price feathers={g.feathers} stars={g.stars} className="text-ui" /> : null}
                </div>
                {tab === "mine" ? (
                  <WishButton k={k} />
                ) : (
                  <button type="button" disabled={Boolean(g.limited && g.limited !== "season") || !canAfford(home, g)} className="btn btn-approve h-11 min-h-0 shrink-0 px-3 text-ui" onClick={() => setGift(k)}>
                    <Icon name="gift" className="size-4" />
                    선물
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {gift && <GiftNote k={gift} home={home} actions={actions} onClose={() => setGift(null)} onSent={onClose} />}
    </Sheet>
  );
}

/** 선물에 붙일 한마디를 적고 보낸다 */
export function GiftNote({ k, home, actions, onClose, onSent }: { k: string; home: HomeView; actions: HomeActions; onClose: () => void; onSent?: () => void }) {
  const g = goodOf(k)!;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const partner = home.members.length > 1;
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${g.name} 선물하기`}
      footer={
        <button
          type="button"
          className="btn btn-approve h-12 w-full"
          disabled={busy || !partner}
          onClick={async () => {
            setBusy(true);
            const ok = await buyGood(actions, k, "partner", note);
            setBusy(false);
            if (ok) {
              onClose();
              onSent?.();
            }
          }}
        >
          <Icon name="gift" className="size-[18px]" />
          포장해서 두기 · <Price feathers={g.feathers} stars={g.stars} />
        </button>
      }
    >
      <div className="flex items-center gap-4">
        <GoodThumb k={k} className="h-20 w-20 shrink-0" />
        <p className="text-body text-dim">포장 상자로 방 바닥에 놓여요. 무엇인지는 상대가 풀어 봐야 알아요. 오늘이 기념일이나 생일이면 그날이 꼬리표에 남아요.</p>
      </div>
      <label className="mt-4 block">
        <span className="mb-1.5 block text-ui font-semibold">한마디(안 써도 돼요)</span>
        <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={40} placeholder="상자에 붙이는 쪽지" />
      </label>
    </Sheet>
  );
}

// ── 포장 상자를 풀었다 ──────────────────────────────────────────

export interface Opened {
  key: string;
  name: string;
  from: string;
  occasion: string | null;
  note: string;
  tag: string;
  where: string;
}

export function OpenedSheet({ opened, onClose }: { opened: Opened; onClose: () => void }) {
  const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <Sheet
      open
      onClose={onClose}
      title="선물 상자를 풀었어요"
      footer={
        <button type="button" className="btn btn-approve h-12 w-full" onClick={onClose}>
          고마워요
        </button>
      }
    >
      <div className="flex flex-col items-center text-center">
        <div className={reduce ? "" : "unwrap-pop"}>
          <GoodThumb k={opened.key} className="h-32 w-32" />
        </div>
        <p className="mt-3 text-heading font-semibold">{opened.name}</p>
        <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-glass px-3 py-1 text-ui">
          <Icon name="tag" className="size-4 text-dim" />
          {opened.tag}
        </p>
        {opened.note && <p className="mt-3 max-w-[24rem] rounded-xl bg-glass px-4 py-3 text-body">“{opened.note}”</p>}
        <p className="mt-3 text-aside text-dim">{opened.where}. 연대기에도 남았어요.</p>
      </div>
    </Sheet>
  );
}

// ── 살펴보기: 이웃 방의 물건·사람, 집들이 방의 물건 ─────────────

export function InspectSheet({ keys, title, tag, onClose }: { keys: string[]; title: string; tag?: string | null; onClose: () => void }) {
  const goods = keys.map((k) => goodOf(k)).filter(Boolean) as Good[];
  return (
    <Sheet open onClose={onClose} title={title}>
      {tag && (
        <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-glass px-3 py-1 text-ui">
          <Icon name="tag" className="size-4 text-dim" />
          {tag}
        </p>
      )}
      <ul className="space-y-2">
        {goods.map((g) => {
          const limited = limitedLine(g);
          return (
            <li key={g.key} className="flex items-center gap-3 rounded-xl bg-glass p-3">
              <GoodThumb k={g.key} className="h-16 w-16 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-body leading-tight font-semibold">{g.name}</p>
                <p className="mt-0.5 text-aside text-dim">{g.blurb}</p>
                {g.free ? (
                  <p className="text-aside text-dim">누구나 가진 것</p>
                ) : (
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-ui">
                    {(!g.limited || g.limited === "season" || g.limited === "peddler") && <Price feathers={g.feathers} stars={g.stars} className="font-semibold" />}
                    {limited && <span className="text-aside text-dim">{limited}</span>}
                  </p>
                )}
              </div>
              {!g.free && <WishButton k={g.key} />}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-aside text-dim">하트를 누르면 찜에 모이고, 상대에게도 보여요.</p>
    </Sheet>
  );
}

// ── 시즌 패스 ───────────────────────────────────────────────────

function rewardLine(r: PassReward, month: number): ReactNode {
  if (r.feathers) return <Feathers n={r.feathers} />;
  if (r.stars) return <Stars n={r.stars} />;
  if (r.good !== undefined) {
    const k = seasonGoods(month)[r.good];
    return <span>{k ? (goodOf(k)?.name ?? "시즌 물건") : "깃털 100"}</span>;
  }
  return null;
}

export function PassSheet({ home, actions, onClose }: { home: HomeView; actions: HomeActions; onClose: () => void }) {
  const confirm = useConfirm();
  const pass = home.pass;
  const month = monthOf(Date.now());
  const season = seasonDef(month);
  if (!pass) return null;
  const level = pass.level;
  const inLevel = pass.xp - level * PASS_LEVEL_XP;
  // 별을 얻을 길이 없으면(결제 전, 별 없음) 패스로 여는 줄은 보이지 않는다: 누구나 받는 줄 하나만
  const paid = starsShown(home) || pass.premium;
  return (
    <Sheet open onClose={onClose} title={<span className="flex items-center justify-between gap-3">{month}월 시즌 패스 <Wallet home={home} /></span>}>
      <div className="rounded-xl bg-glass px-4 py-3">
        <p className="text-body font-semibold">{season ? `${season.name} · ${season.blurb}` : "이달의 패스"}</p>
        <p className="mt-0.5 text-aside text-dim">{monthDay(seasonLastDay(Date.now()))}까지. 둘이 지내면(첫 방문, 일기, 청소, 물 주기, 방명록, 집들이 투표, 선물 풀기) 함께 점수가 쌓여요.</p>
        <p className="mt-3 text-ui">
          {level >= PASS_LEVELS ? (
            <b className="font-semibold">끝 단계까지 왔어요</b>
          ) : (
            <>
              <b className="tnum font-semibold">{level + 1}단계</b>
              <span className="tnum text-dim">까지 {PASS_LEVEL_XP - inLevel}점 남았어요</span>
            </>
          )}
        </p>
        <div className="mt-1.5 flex items-center gap-3">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-well" role="meter" aria-valuenow={level >= PASS_LEVELS ? 100 : inLevel} aria-valuemin={0} aria-valuemax={PASS_LEVEL_XP} aria-label="다음 단계까지">
            <div className="h-full rounded-full bg-foreground/70" style={{ width: `${level >= PASS_LEVELS ? 100 : Math.max(3, inLevel)}%` }} />
          </div>
          <span className="tnum text-aside text-dim">{level >= PASS_LEVELS ? "다 찼어요" : `${inLevel}/${PASS_LEVEL_XP}`}</span>
        </div>
      </div>
      {!pass.premium && paid && (
        <button
          type="button"
          className="btn btn-approve mt-3 h-12 w-full"
          disabled={(home.stars ?? 0) < PASS_STARS}
          onClick={async () => {
            const ok = await confirm({ title: "이달의 패스를 열까요?", detail: `별 ${PASS_STARS}개로 열면 둘 다 아래 줄을 받아요. 이미 닿은 단계도 바로 받을 수 있어요.`, verb: "열기" });
            if (ok) await actions.act("/pass/premium");
          }}
        >
          <Icon name="ticket" className="size-[18px]" />
          패스 열기 · <Stars n={PASS_STARS} />
        </button>
      )}
      <div className="mt-4 mb-1.5 flex items-center gap-2 text-aside text-dim" aria-hidden>
        <span className="w-8 shrink-0 text-center">단계</span>
        <span className="flex-1 px-1">누구나 받는 것</span>
        {paid && <span className="flex-1 px-1">패스를 열면</span>}
      </div>
      <ol className="space-y-1.5">
        {Array.from({ length: PASS_LEVELS }, (_, i) => {
          const lv = i + 1;
          const reached = level >= lv;
          const cell = (track: "f" | "p", r: PassReward) => {
            const slot = passSlot(track, lv);
            const got = pass.claimed.includes(slot);
            const open = reached && !got && (track === "f" || pass.premium);
            return (
              <div className={`flex min-h-12 flex-1 items-center justify-between gap-2 rounded-lg px-3 py-2 text-ui ${track === "p" ? "bg-glass-raised" : "bg-glass"}`}>
                <span className={`min-w-0 truncate ${track === "p" && !pass.premium ? "text-dim" : ""}`}>{rewardLine(r, month)}</span>
                {got ? (
                  <Icon name="check" className="size-4 shrink-0 text-dim" title="받았어요" />
                ) : open ? (
                  <button type="button" className="btn btn-approve h-11 min-h-0 shrink-0 px-3 text-aside" onClick={() => void actions.act("/pass/claim", { slot })}>
                    받기
                  </button>
                ) : track === "p" && !pass.premium ? (
                  <Icon name="lock" className="size-4 shrink-0 text-dim" title="패스를 열면" />
                ) : null}
              </div>
            );
          };
          return (
            <li key={lv} className="flex items-center gap-2">
              <span className={`tnum w-8 shrink-0 text-center text-ui font-semibold ${reached ? "" : "text-dim"}`}>{lv}</span>
              {cell("f", PASS_FREE[i])}
              {paid && cell("p", PASS_PREMIUM[i])}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-aside text-dim">{paid ? "오른쪽 줄은 패스를 연 블라썸이 받아요. " : ""}달이 바뀌면 새 패스가 시작돼요.</p>
    </Sheet>
  );
}

// ── 방 통째로 저장하기 ──────────────────────────────────────────

export function RoomSetsSheet({ home, actions, onClose }: { home: HomeView; actions: HomeActions; onClose: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [sets, setSets] = useState<RoomSet[] | null>(null);
  const [name, setName] = useState("");
  useEffect(() => {
    get<{ sets: RoomSet[] }>("/rooms/sets")
      .then((r) => setSets(r.sets))
      .catch(() => setSets([]));
  }, []);
  return (
    <Sheet open onClose={onClose} title="방 저장">
      <p className="mb-3 text-ui text-dim">지금 방을 통째로 저장해 두고, 계절마다 갈아 끼워요. 저장한 방으로 바꾸면 그 방에 없던 물건은 창고로 가요(창고는 칸 제한이 없어요).</p>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const r = await post<{ sets: RoomSet[] }>("/rooms/sets", { name });
            setSets(r.sets);
            setName("");
            toast.show("지금 방을 저장했어요");
          } catch (err) {
            toast.show(err instanceof ApiError ? err.message : "저장하지 못했어요.");
          }
        }}
      >
        <input className="field h-11" value={name} onChange={(e) => setName(e.target.value)} maxLength={12} placeholder="이름(예: 겨울 방)" aria-label="저장할 방 이름" />
        <button type="submit" className="btn btn-approve h-11 shrink-0 px-4 text-ui" disabled={!name.trim()}>
          저장
        </button>
      </form>
      {!sets ? (
        <p className="py-8 text-center text-body text-dim">불러오는 중</p>
      ) : sets.length === 0 ? (
        <p className="mt-4 rounded-xl bg-glass px-4 py-6 text-center text-body text-dim">저장한 방이 아직 없어요.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {sets.map((s) => (
            <li key={s.id} className="rounded-xl bg-glass p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-body font-semibold">{s.name}</p>
                  <p className="text-aside text-dim">
                    물건 {s.room.items.length}개{s.missing ? ` · 이제 없는 물건 ${s.missing}개는 빠져요` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    className="btn btn-approve h-11 min-h-0 px-3 text-ui"
                    onClick={async () => {
                      const ok = await confirm({ title: `'${s.name}'으로 바꿀까요?`, detail: "지금 방에서 그 방에 없던 물건은 창고로 가요. 지금 방도 남기려면 먼저 저장해 두세요.", verb: "바꾸기" });
                      if (ok && (await actions.act(`/rooms/sets/${s.id}/apply`))) onClose();
                    }}
                  >
                    이 방으로
                  </button>
                  <button
                    type="button"
                    className="btn btn-pill h-11 min-h-0 px-3 text-ui"
                    aria-label={`${s.name} 지우기`}
                    onClick={async () => {
                      const ok = await confirm({ title: `'${s.name}'을 지울까요?`, detail: "저장해 둔 배치만 사라지고, 물건은 그대로예요.", verb: "지우기" });
                      if (!ok) return;
                      const r = await del<{ sets: RoomSet[] }>(`/rooms/sets/${s.id}`).catch(() => null);
                      if (r) setSets(r.sets);
                    }}
                  >
                    <Icon name="trash" className="size-4" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-aside text-dim">벽지·바닥도 함께 돌아가요(가진 것일 때). 지금 방 {home.items.filter((i) => i.place === "room").length}개 물건.</p>
    </Sheet>
  );
}

// ── 날씨 장수 ───────────────────────────────────────────────────

export function PeddlerSheet({ home, actions, onClose }: { home: HomeView; actions: HomeActions; onClose: () => void }) {
  const p = home.peddler;
  if (!p) return null;
  const snow = p.sky === "snow";
  return (
    <Sheet open onClose={onClose} title={<span className="flex items-center justify-between gap-3">{snow ? "눈 오는 날의 장수" : "비 오는 날의 장수"} <Wallet home={home} /></span>}>
      <p className="mb-3 text-ui">
        {p.firstSnow ? "올겨울 첫눈이에요! 눈사람을 가져왔어요. " : ""}
        {snow ? "눈이 오는 오늘만 파는 물건이에요." : "비가 오는 오늘만 파는 물건이에요."} 자정이 지나면 장수는 떠나요.
      </p>
      <ul className="grid grid-cols-2 gap-2.5">
        {p.stock.map((k) => {
          const def = itemDef(k)!;
          const g = goodOf(k)!;
          return (
            <li key={k} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
              <ItemThumb itemKey={k} className="h-20 w-full" />
              <p className="mt-1 text-body leading-tight font-semibold">{def.name}</p>
              <p className="mt-0.5 text-aside leading-snug text-dim">{def.blurb}</p>
              <Stars n={g.stars} className="text-ui font-semibold" />
              <button
                type="button"
                disabled={!canAfford(home, g)}
                className="btn btn-approve mt-2 h-11 w-full text-ui"
                onClick={async () => {
                  const r = await actions.act("/peddler/buy", { key: k });
                  if (r?.added?.place === "room") actions.arrange(r.added.id);
                }}
              >
                {canAfford(home, g) ? "사기" : "별이 모자라요"}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-aside text-dim">뽑기가 아니에요. 보이는 것을 사면 그것을 받아요.</p>
    </Sheet>
  );
}

// ── 함께 키우는 동물 ────────────────────────────────────────────

export function PetsSheet({ home, actions, onClose, focus }: { home: HomeView; actions: HomeActions; onClose: () => void; focus?: string }) {
  const toast = useToast();
  const [kind, setKind] = useState<"cat" | "dog">("cat");
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(focus ?? null);
  const [newName, setNewName] = useState("");
  const owned = new Set(home.unlocks ?? []);
  const pets = home.pets;
  const homes = useMemo(() => new Set(home.items.filter((i) => i.place === "room").map((i) => i.key)), [home.items]);
  return (
    <Sheet open onClose={onClose} title={<span className="flex items-center justify-between gap-3">함께 키우는 동물 <Wallet home={home} /></span>}>
      {pets.length > 0 && (
        <ul className="space-y-2">
          {pets.map((p) => {
            const def = PETS.find((d) => d.kind === p.kind)!;
            return (
              <li key={p.id} className="rounded-xl bg-glass p-3">
                <div className="flex items-center justify-between gap-2">
                  {renaming === p.id ? (
                    <form
                      className="flex flex-1 gap-2"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (await actions.act(`/pets/${p.id}`, { name: newName }, "PATCH")) setRenaming(null);
                      }}
                    >
                      <input className="field h-11" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={8} autoFocus aria-label={`${p.name}의 새 이름`} />
                      <button type="submit" className="btn btn-approve h-11 px-3 text-ui">
                        저장
                      </button>
                    </form>
                  ) : (
                    <>
                      <div>
                        <p className="text-body font-semibold">{p.name}</p>
                        <p className="text-aside text-dim">
                          {def.name}
                          {homes.has(def.home) ? ` · ${itemDef(def.home)?.name} 앞에서 자요` : ` · ${josa(itemDef(def.home)?.name ?? "집", "이", "가")} 있으면 그 앞에서 자요`}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-pill h-11 min-h-0 px-3 text-ui"
                        onClick={() => {
                          setRenaming(p.id);
                          setNewName(p.name);
                        }}
                      >
                        <Icon name="pencil" className="size-4" />
                        이름
                      </button>
                    </>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`${p.name}의 옷`}>
                  <button type="button" aria-pressed={!p.wear} className={`h-11 rounded-full px-3 text-aside ${!p.wear ? "bg-glass-raised font-semibold ring-1 ring-foreground" : "bg-well"}`} onClick={() => void actions.act(`/pets/${p.id}`, { wear: null }, "PATCH")}>
                    안 입기
                  </button>
                  {PET_WEARS.map((w) =>
                    owned.has(w.key) ? (
                      <button key={w.key} type="button" aria-pressed={p.wear === w.key} className={`h-11 rounded-full px-3 text-aside ${p.wear === w.key ? "bg-glass-raised font-semibold ring-1 ring-foreground" : "bg-well"}`} onClick={() => void actions.act(`/pets/${p.id}`, { wear: w.key }, "PATCH")}>
                        {w.name}
                      </button>
                    ) : (
                      <button key={w.key} type="button" className="inline-flex h-11 items-center gap-1 rounded-full bg-well px-3 text-aside text-dim" onClick={() => actions.openSheet({ kind: "unlock", key: w.key })}>
                        {w.name} <Feathers n={w.price} />
                      </button>
                    ),
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {pets.length < MAX_PETS ? (
        <form
          className="mt-4 rounded-xl bg-glass p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const def = PETS.find((d) => d.kind === kind)!;
            if ((home.coins ?? 0) < def.price) return toast.show(`깃털이 ${def.price - (home.coins ?? 0)}개 모자라요.`);
            if (await actions.act("/pets", { kind, name })) setName("");
          }}
        >
          <p className="text-body font-semibold">새 식구 데려오기</p>
          <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="어떤 동물">
            {PETS.map((d) => (
              <button key={d.kind} type="button" role="radio" aria-checked={kind === d.kind} onClick={() => setKind(d.kind)} className={`flex h-14 flex-col items-center justify-center rounded-xl text-ui ${kind === d.kind ? "bg-glass-raised font-semibold ring-2 ring-foreground" : "bg-well"}`}>
                {d.name}
                <Feathers n={d.price} className="text-aside" />
              </button>
            ))}
          </div>
          <label className="mt-3 block">
            <span className="mb-1.5 block text-ui font-semibold">이름</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={8} placeholder={kind === "cat" ? "예: 나비" : "예: 콩이"} />
          </label>
          <button type="submit" className="btn btn-approve mt-3 h-12 w-full" disabled={!name.trim()}>
            <Icon name="paw" className="size-[18px]" />
            데려오기
          </button>
        </form>
      ) : (
        <p className="mt-3 text-aside text-dim">동물은 {MAX_PETS}마리까지 함께 살아요.</p>
      )}
      <p className="mt-3 text-aside text-dim">방을 돌아다니다 사람 곁에 오고, 밤이면 캣타워·강아지 집 앞에서 자요. 누르면 쓰다듬어요.</p>
    </Sheet>
  );
}

// ── 몸짓·네컷 꾸밈·동물 옷 사기 ────────────────────────────────

export function UnlockSheet({ k, home, actions, onClose }: { k: string; home: HomeView; actions: HomeActions; onClose: () => void }) {
  const g = goodOf(k);
  const [gift, setGift] = useState(false);
  const owned = home.unlocks?.includes(k);
  const partner = home.members.length > 1;
  if (!g) return null;
  return (
    <Sheet open onClose={onClose} title={<span className="flex items-center justify-between gap-3">{g.name} <Wallet home={home} /></span>}>
      <div className="flex items-center gap-4">
        <GoodThumb k={k} className="h-20 w-20 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-body">{g.blurb}</p>
          {motionDef(k) && <p className="mt-1 text-aside text-dim">한 번 사면 둘 다 써요. 상대를 누른 판에 나와요.</p>}
          <Price feathers={g.feathers} stars={g.stars} className="mt-1 text-ui font-semibold" />
        </div>
        <WishButton k={k} />
      </div>
      {owned ? (
        <p className="mt-4 rounded-xl bg-glass px-4 py-3 text-body">이미 블라썸에 있어요.</p>
      ) : (
        <div className="mt-4 grid gap-2">
          <button
            type="button"
            disabled={!canAfford(home, g)}
            className="btn btn-approve h-12"
            onClick={async () => {
              if (await buyGood(actions, k)) onClose();
            }}
          >
            {canAfford(home, g) ? "우리 블라썸에 들이기" : g.stars ? "별이 모자라요" : "깃털이 모자라요"}
          </button>
          {partner && (
            <button type="button" className="btn btn-pill h-12" disabled={!canAfford(home, g)} onClick={() => setGift(true)}>
              <Icon name="gift" className="size-[18px]" />
              상대에게 선물하기
            </button>
          )}
        </div>
      )}
      {gift && <GiftNote k={k} home={home} actions={actions} onClose={() => setGift(false)} onSent={onClose} />}
    </Sheet>
  );
}

// ── 위젯 ────────────────────────────────────────────────────────

/** Scriptable(아이폰 앱) 위젯: 우리 방 그림 위에 둘의 모습과 함께한 날 */
export function widgetScript(url: string) {
  return `// 블라썸 위젯 (Scriptable)
const r = await new Request("${url}").loadJSON()
const w = new ListWidget()
w.backgroundColor = new Color("#CFE6EF")
if (r.room) {
  const img = await new Request(r.room).loadImage()
  w.backgroundImage = img
}
w.addSpacer()
const row = w.addStack()
row.centerAlignContent()
for (const p of [r.me, r.partner].filter(Boolean)) {
  const s = row.addImage(await new Request(p.sprite).loadImage())
  s.imageSize = new Size(26, 40)
  row.addSpacer(4)
}
row.addSpacer()
const t = row.addText(r.partner ? (r.partner.online ? r.partner.name + " 들어와 있어요" : r.partner.name) : r.home)
t.font = Font.semiboldSystemFont(12)
t.textColor = new Color("#2E3438")
const d = w.addText(r.together ? "함께한 지 " + r.together + "일" : r.home)
d.font = Font.systemFont(11)
d.textColor = new Color("#4A5458")
w.url = "${location.origin}"
Script.setWidget(w)
Script.complete()`;
}

export function WidgetSheet({ onUpload, onClose }: { onUpload: () => Promise<boolean>; onClose: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [view, setView] = useState<WidgetView | null>(null);
  useEffect(() => {
    get<{ widget: WidgetView }>("/widget")
      .then((r) => setView(r.widget))
      .catch(() => toast.show("위젯을 불러오지 못했어요."));
  }, [toast]);
  const url = view?.token ? `${location.origin}/api/w/${view.token}` : null;
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.show(`${josa(what, "을", "를")} 복사했어요`);
    } catch {
      toast.show("복사하지 못했어요. 길게 눌러 복사해 주세요.");
    }
  };
  return (
    <Sheet open onClose={onClose} title="홈 화면 위젯">
      <p className="text-ui text-dim">폰 홈 화면에 우리 방과 둘의 모습을 띄워요. 아이폰은 Scriptable 앱의 위젯에 아래 스크립트를 넣으면 돼요. 방 그림은 블라썸을 열 때마다 새로 그려 올려요.</p>
      {!view ? (
        <p className="py-8 text-center text-body text-dim">불러오는 중</p>
      ) : !url ? (
        <button
          type="button"
          className="btn btn-approve mt-4 h-12 w-full"
          onClick={async () => {
            const r = await post<{ widget: WidgetView }>("/widget/token").catch(() => null);
            if (r) {
              setView(r.widget);
              void onUpload();
            }
          }}
        >
          <Icon name="phoneWidget" className="size-[18px]" />
          위젯 주소 만들기
        </button>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="rounded-xl bg-glass p-3">
            <p className="text-ui font-semibold">내 위젯 주소</p>
            <p className="mt-1 text-aside break-all text-dim">{url}</p>
            <p className="mt-1 text-aside text-dim">이 주소를 아는 사람은 우리 방 그림과 이름을 볼 수 있어요. 새로 만들면 전 주소는 바로 못 써요.</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-raised h-11 text-ui" onClick={() => void copy(widgetScript(url), "위젯 스크립트")}>
                <Icon name="copy" className="size-4" />
                스크립트 복사
              </button>
              <button
                type="button"
                className="btn btn-pill h-11 text-ui"
                onClick={async () => {
                  const ok = await confirm({ title: "위젯 주소를 새로 만들까요?", detail: "지금 위젯은 새 주소로 바꿔 넣어야 다시 보여요.", verb: "새로 만들기" });
                  if (!ok) return;
                  const r = await post<{ widget: WidgetView }>("/widget/token").catch(() => null);
                  if (r) setView(r.widget);
                }}
              >
                <Icon name="refresh" className="size-4" />
                새 주소
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-glass p-3">
            <p className="text-ui">{view.imageAt ? `방 그림: ${new Date(view.imageAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "방 그림이 아직 없어요"}</p>
            <button
              type="button"
              className="btn btn-raised h-11 min-h-0 shrink-0 px-3 text-ui"
              onClick={async () => {
                if (await onUpload()) {
                  setView({ ...view, imageAt: Date.now() });
                  toast.show("지금 방을 그려 올렸어요");
                } else toast.show("방 그림을 올리지 못했어요.");
              }}
            >
              지금 그려 올리기
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

// ── 생일 ────────────────────────────────────────────────────────

/**
 * 생일(월·일)을 고르는 칸. 저장은 설정의 저장 단추가 한다: 월과 날이 다 있으면 "MM-DD", 둘 다 없으면 null,
 * 하나만 골랐으면 undefined(아직 다 고르지 않았다).
 */
export function BirthdayInput({ initial, onChange }: { initial: string | null; onChange: (v: string | null | undefined) => void }) {
  const [m, setM] = useState(initial ? Number(initial.slice(0, 2)) : 0);
  const [d, setD] = useState(initial ? Number(initial.slice(3, 5)) : 0);
  useEffect(() => {
    onChange(m && d ? `${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : !m && !d ? null : undefined);
  }, [m, d, onChange]);
  return (
    <div className="block">
      <span className="mb-1.5 block text-ui font-semibold">내 생일</span>
      <div className="grid grid-cols-2 gap-2">
        <select className="field" value={m} onChange={(e) => setM(Number(e.target.value))} aria-label="생일 월">
          <option value={0}>월</option>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1}월
            </option>
          ))}
        </select>
        <select className="field" value={d} onChange={(e) => setD(Number(e.target.value))} aria-label="생일 날">
          <option value={0}>일</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1}일
            </option>
          ))}
        </select>
      </div>
      <p className="mt-1.5 text-aside text-dim">생일 사흘 전에 상대에게 내가 찜한 것을 알려 줘요.</p>
    </div>
  );
}

