// 둘이 사는 둥지에 더한 판들: 옷장, 선물함, 선물 보내기, 사진 액자, 도감, 연대기, 둥지 떠나기, jarvis 밖에서 들어오기.

import { useEffect, useId, useMemo, useState } from "react";
import { ITEMS, itemDef } from "../../shared/catalog";
import type { ChronicleEntry, CollectionView, GiftView, HomeResponse, HomeView, Me, Wardrobe } from "../../shared/api";
import { SETS } from "../../shared/beauty";
import { COLORS, WEARS, coupleLook, outfitNow, SITUATION_NAMES, SITUATIONS, wearDef, type Look, type Situation, type WearSlot } from "../../shared/look";
import { monthOf, onSale } from "../../shared/goods";
import { situationNow } from "../life/sprite";
import { api, ApiError, get, hashPassword, post, put } from "../lib/api";
import { OUTSIDE_HOST } from "../lib/site";
import { stamp } from "../lib/time";
import { useToast } from "../lib/toast";
import { josa } from "../lib/josa";
import { Character, DRAWN } from "../life/char";
import { ItemThumb } from "../room/Thumb";
import { Room } from "../room/Room";
import { useConfirm } from "../ui/confirm";
import { Feathers, Icon, Price, Stars } from "../ui/icons";
import { Sheet } from "../ui/sheet";
import type { HomeActions } from "./Home";
import { GiftNote, WishButton } from "./more";

// ── 옷장 ────────────────────────────────────────────────────────

/** 옷장의 칸. 캐릭터 칸은 손으로 그린 캐릭터 화면에서만(코드로 그린 사람에게는 캐릭터가 없다). */
const SLOT_NAMES = (
  [
    ["char", "캐릭터"],
    ["color", "색"],
    ["outfit", "옷"],
    ["hood", "후드"],
    ["hat", "모자"],
    ["cape", "망토"],
    ["glasses", "안경"],
  ] as [WearSlot, string][]
).filter(([k]) => DRAWN || k !== "char");

/** 사람 하나를 크게(옷장·떠나기). outfit 을 주면 그 옷으로, 아니면 지금 상황에 고른 옷으로 */
export function Portrait({
  look,
  spin = 0,
  className = "h-36 w-32",
  pose = "stand",
  outfit,
}: {
  look: Look;
  spin?: number;
  className?: string;
  pose?: "stand" | "wave" | "happy";
  outfit?: string | null;
}) {
  const uid = useId().replace(/:/g, "");
  const [t, setT] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = () => {
      setT(performance.now() - start);
      raf = requestAnimationFrame(tick);
    };
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <svg viewBox="-24 -50 48 56" className={className} aria-hidden>
      <ellipse cx={0} cy={1} rx={16} ry={6} fill="var(--well)" />
      <Character id={`portrait-${uid}`} v={{ x: 0, y: 0, z: 0, face: Math.PI / 4 + spin, pose, t, look, blink: t % 4200 < 130, ...(outfit !== undefined ? { outfit } : {}) }} />
    </svg>
  );
}

export function WardrobeSheet({ home, me, onClose, onSaved }: { home: HomeView; me: Me; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [ward, setWard] = useState<Wardrobe | null>(null);
  const [look, setLook] = useState<Look | null>(null);
  const [slot, setSlot] = useState<WearSlot>(SLOT_NAMES[0][0]);
  const [sit, setSit] = useState<Situation>(() => situationNow());
  const [coins, setCoins] = useState(home.coins ?? 0);
  const [stars, setStars] = useState(home.stars ?? 0);
  const [busy, setBusy] = useState(false);
  const [gift, setGift] = useState<string | null>(null);
  const partner = home.members.find((m) => m.id !== me.id);
  useEffect(() => {
    get<{ wardrobe: Wardrobe }>("/wardrobe")
      .then((r) => {
        setWard(r.wardrobe);
        setLook(r.wardrobe.look);
      })
      .catch(() => toast.show("옷장을 열지 못했어요."));
  }, [toast]);
  if (!ward || !look)
    return (
      <Sheet open onClose={onClose} title="옷장">
        <p className="py-10 text-center text-body text-dim">옷장을 여는 중</p>
      </Sheet>
    );
  const owned = (k: string) => Boolean(wearDef(k)?.free) || ward.owned.includes(k);
  const changed = JSON.stringify(look) !== JSON.stringify(ward.look);
  // 입어 보는 중: 아직 없는 옷이 섞였으면 저장하지 않는다(사면 입을 수 있다)
  const pieces = [look.char, look.color, look.hood, look.hat, look.cape, look.glasses, ...SITUATIONS.map((s) => look.outfits[s])].filter(Boolean) as string[];
  const trying = pieces.filter((k) => !owned(k));
  const list = WEARS.filter((w) => w.slot === slot && (!w.season || w.season === monthOf(Date.now()) || owned(w.key)))
    .sort((a, b) => (slot === "outfit" ? Number(b.when === sit) - Number(a.when === sit) : 0));
  const selected = (k: string) => (slot === "outfit" ? look.outfits[sit] === k : look[slot as Exclude<WearSlot, "outfit">] === k);
  const choose = (k: string | null) => setLook(slot === "outfit" ? { ...look, outfits: { ...look.outfits, [sit]: k } } : { ...look, [slot]: k });
  const previewOutfit = outfitNow(look, sit);

  async function buy(key: string) {
    setBusy(true);
    try {
      const r = await post<{ wardrobe: Wardrobe; coins: number; stars: number }>("/shop/wear", { key, for: "me" });
      setWard(r.wardrobe);
      setCoins(r.coins);
      setStars(r.stars);
      const def = wearDef(key)!;
      toast.show(def.pair ? `${josa(def.name, "을", "를")} 샀어요. 짝은 상대에게 상자로 갔어요` : `${josa(def.name, "을", "를")} 샀어요`);
      onSaved();
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "사지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!look) return;
    setBusy(true);
    try {
      const r = await put<{ wardrobe: Wardrobe }>("/me/look", { look });
      setWard(r.wardrobe);
      toast.show("갈아입었어요");
      onSaved();
      onClose();
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "갈아입지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  const together = partner && coupleLook(look, partner.look);
  const afford = (k: string) => {
    const def = wearDef(k)!;
    return def.stars ? stars >= def.stars : coins >= def.price;
  };
  /** 상대에게 선물할 수 있나: 상대가 있고, 지금 파는 옷(누구나 가진 것·지난 시즌 것은 안 판다)이고, 짝 옷이 아니고, 상대가 아직 없는 옷. 내가 가졌는지는 상관없다. */
  const giftable = (k: string) => {
    const def = wearDef(k);
    return Boolean(partner && def && !def.pair && onSale(k, Date.now()) && !ward.partnerHas.includes(k));
  };
  const GiftButton = ({ k }: { k: string }) => (
    <button type="button" disabled={busy || !afford(k)} onClick={() => setGift(k)} className="btn btn-pill h-9 min-h-0 flex-1 px-1 text-aside" aria-label={`${wearDef(k)?.name ?? ""} 선물`}>
      <Icon name="gift" className="size-3.5" />
      선물
    </button>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title="옷장"
      footer={
        trying.length ? (
          <p className="flex h-12 items-center justify-center rounded-xl bg-glass px-3 text-center text-ui text-dim">입어 보는 중이에요. {trying.map((k) => wearDef(k)?.name).join(", ")}을(를) 사면 입을 수 있어요</p>
        ) : (
          <button type="button" className="btn btn-approve h-12 w-full" disabled={!changed || busy} onClick={save}>
            {changed ? "이렇게 입기" : "지금 입은 옷"}
          </button>
        )
      }
    >
      <div className="flex items-center gap-4">
        <Portrait look={look} outfit={previewOutfit} className="h-36 w-32 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold">{me.name}</p>
          <p className="mt-1 text-ui text-dim">
            {[DRAWN && wearDef(look.char)?.name, wearDef(look.color)?.name, previewOutfit && wearDef(previewOutfit)?.name, look.hat && wearDef(look.hat)?.name, look.cape && wearDef(look.cape)?.name, look.glasses && wearDef(look.glasses)?.name]
              .filter(Boolean)
              .join(", ")}
          </p>
          {partner && (
            <p className="mt-2 text-aside text-dim">{together ? `${partner.name}님과 커플룩이에요. 둘이 가까이 서면 하트를 띄워요.` : `${partner.name}님과 같은 후드·같은 색, 또는 짝 옷을 한 벌씩 입으면 커플룩이 돼요.`}</p>
          )}
          <p className="mt-2 flex items-center gap-3 text-ui">
            <Feathers n={coins} />
            <Stars n={stars} />
          </p>
        </div>
      </div>
      {DRAWN && <p className="mt-3 rounded-lg bg-glass px-3 py-2 text-aside text-dim">그림에는 캐릭터·색·옷과 산타 모자·산타 망토가 보여요. 옷은 상황마다 골라 두면 밤·비·눈에 알아서 갈아입어요. 후드·다른 모자·안경 그림은 곧 더해요.</p>}
      <div className="scroll-row -mx-5 mt-4 flex gap-1.5 overflow-x-auto px-5 pb-1" role="tablist" aria-label="옷 종류">
        {SLOT_NAMES.map(([k, name]) => (
          <button key={k} type="button" role="tab" aria-selected={slot === k} onClick={() => setSlot(k)} className={`focus-ring h-11 shrink-0 rounded-full border px-4 text-ui ${slot === k ? "border-edge bg-glass-raised font-medium text-foreground" : "border-transparent text-dim"}`}>
            {name}
          </button>
        ))}
      </div>
      {slot === "outfit" && (
        <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="어느 상황의 옷">
          {SITUATIONS.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={sit === s} onClick={() => setSit(s)} className={`h-9 rounded-full px-3 text-aside ${sit === s ? "bg-glass-raised font-semibold ring-1 ring-foreground" : "bg-well text-dim"}`}>
              {SITUATION_NAMES[s]}
            </button>
          ))}
        </div>
      )}
      <ul className="mt-3 grid grid-cols-3 items-start gap-2 sm:grid-cols-4">
        {(slot === "hat" || slot === "cape" || slot === "glasses" || slot === "outfit") && (
          <li>
            <button
              type="button"
              aria-pressed={slot === "outfit" ? look.outfits[sit] === null : (look[slot] ?? null) === null}
              onClick={() => choose(null)}
              className={`flex h-full min-h-[132px] w-full flex-col items-center justify-center rounded-xl p-2 text-ui ${(slot === "outfit" ? look.outfits[sit] === null : (look[slot] ?? null) === null) ? "bg-glass-raised ring-2 ring-foreground" : "bg-glass"}`}
            >
              <Icon name="x" className="size-6 text-dim" />
              <span className="mt-2">{slot === "outfit" ? (sit === "day" ? "후드 색 그대로" : "평소 옷 그대로") : "안 쓰기"}</span>
            </button>
          </li>
        )}
        {list.map((w) => {
          const has = owned(w.key);
          const on = selected(w.key);
          const preview: Look = slot === "outfit" ? { ...look, outfits: { ...look.outfits, [sit]: w.key } } : { ...look, [slot]: w.key };
          const swatch = slot === "color" ? COLORS[w.key] : null;
          const limited = w.season ? `${w.season}월 한정` : w.pair ? "둘이 한 벌씩" : null;
          return (
            <li key={w.key} className={`flex flex-col items-center rounded-xl p-2 text-center ${on ? "bg-glass-raised ring-2 ring-foreground" : "bg-glass"}`}>
              <button type="button" aria-pressed={on} onClick={() => choose(w.key)} className="flex w-full flex-col items-center" aria-label={`${w.name}${has ? "" : `, 입어 보기`}`}>
                {swatch ? (
                  <span className="mt-2 mb-1 block size-14 rounded-full border border-edge" style={{ background: swatch.base }} />
                ) : (
                  <Portrait look={preview} outfit={slot === "outfit" ? w.key : previewOutfit} className="h-20 w-16" />
                )}
                <span className="mt-1 text-ui leading-tight font-medium">{w.name}</span>
                {limited && <span className="text-meta text-dim">{limited}</span>}
                {ward.gifts[w.key] && <span className="text-meta text-dim">{ward.gifts[w.key]}님의 선물</span>}
              </button>
              {!has && (
                <div className="mt-1.5 grid w-full gap-1">
                  <button type="button" disabled={busy || !afford(w.key)} onClick={() => void buy(w.key)} className="btn btn-approve h-9 min-h-0 w-full text-aside">
                    <Price feathers={w.stars ? 0 : w.price} stars={w.stars ?? 0} />
                  </button>
                  <div className="flex gap-1">
                    {giftable(w.key) && <GiftButton k={w.key} />}
                    <WishButton k={w.key} className="size-9" />
                  </div>
                </div>
              )}
              {/* 이미 가진 옷: 내 것은 그대로 두고 한 벌 더 사서 상대에게 */}
              {has && giftable(w.key) && (
                <div className="mt-1.5 flex w-full">
                  <GiftButton k={w.key} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {gift && (
        <GiftNote
          k={gift}
          home={{ ...home, coins, stars }}
          actions={{
            act: async (path, body) => {
              try {
                await post(path, body);
                return null;
              } catch (e) {
                toast.show(e instanceof ApiError ? e.message : "선물하지 못했어요.");
                return null;
              }
            },
            openSheet: () => undefined,
            arrange: () => undefined,
            reload: async () => {
              onSaved();
              const r = await get<{ wardrobe: Wardrobe }>("/wardrobe").catch(() => null);
              if (r) setWard(r.wardrobe);
              toast.show("선물 상자를 방에 두었어요");
            },
            say: (m) => toast.show(m),
            tryItem: () => undefined,
          }}
          onClose={() => setGift(null)}
        />
      )}
    </Sheet>
  );
}

// ── 선물함 ──────────────────────────────────────────────────────

export function GiftsSheet({ actions, onClose }: { actions: HomeActions; onClose: () => void }) {
  const [gifts, setGifts] = useState<GiftView[] | null>(null);
  useEffect(() => {
    get<{ gifts: GiftView[] }>("/gifts")
      .then((r) => setGifts(r.gifts))
      .catch(() => setGifts([]));
  }, []);
  return (
    <Sheet open onClose={onClose} title="선물함">
      {!gifts ? (
        <p className="py-10 text-center text-body text-dim">여는 중</p>
      ) : gifts.length === 0 ? (
        <p className="rounded-xl bg-glass px-4 py-6 text-center text-body text-dim">와 있는 선물이 없어요.</p>
      ) : (
        <ul className="space-y-2.5">
          {gifts.map((g) => {
            const def = itemDef(g.key)!;
            return (
              <li key={g.id} className="flex items-center gap-3 rounded-xl bg-glass p-3">
                <ItemThumb itemKey={g.key} className="h-16 w-20 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-body font-semibold">{def.name}</p>
                  <p className="text-aside text-dim">{g.from ? `${g.from.home}의 ${g.from.name}님` : "블라썸이 준 기념 선물"} · {stamp(g.at)}</p>
                  {g.note && <p className="mt-1 text-ui">“{g.note}”</p>}
                </div>
                <button
                  type="button"
                  className="btn btn-approve h-11 shrink-0 px-3.5 text-ui"
                  onClick={async () => {
                    const r = await actions.act(`/gifts/${g.id}/open`);
                    if (!r) return;
                    setGifts((list) => list?.filter((x) => x.id !== g.id) ?? null);
                    if (r.added?.place === "room") actions.arrange(r.added.id);
                  }}
                >
                  열기
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}

// ── 선물 보내기 ──────────────────────────────────────────────────

export function SendGiftSheet({ itemId, home, actions, onClose }: { itemId: string; home: HomeView; actions: HomeActions; onClose: () => void }) {
  const toast = useToast();
  const item = home.items.find((i) => i.id === itemId);
  const [homes, setHomes] = useState<{ slug: string; name: string; who: string }[] | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    Promise.all([
      get<{ visitors: { slug: string; home: string; names: string[] }[] }>("/neighbors/visitors").catch(() => ({ visitors: [] })),
      get<{ neighbors: { slug: string; name: string; members: string[] }[] }>("/neighbors").catch(() => ({ neighbors: [] })),
    ]).then(([v, n]) => {
      const seen = new Set<string>();
      const out: { slug: string; name: string; who: string }[] = [];
      for (const x of v.visitors) if (!seen.has(x.slug)) seen.add(x.slug), out.push({ slug: x.slug, name: x.home, who: `${x.names.join(", ")} · 다녀간 이웃` });
      for (const x of n.neighbors) if (!seen.has(x.slug)) seen.add(x.slug), out.push({ slug: x.slug, name: x.name, who: x.members.join(", ") });
      setHomes(out);
    });
  }, []);
  if (!item) return null;
  const def = itemDef(item.key)!;
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${josa(def.name, "을", "를")} 선물하기`}
      footer={
        <button
          type="button"
          className="btn btn-approve h-12 w-full"
          disabled={!to}
          onClick={async () => {
            const r = await actions.act(`/items/${item.id}/gift`, { to, note });
            if (r) onClose();
            else toast.show("보내지 못했어요");
          }}
        >
          보내기
        </button>
      }
    >
      <p className="text-ui text-dim">창고에서 꺼내 이웃 둥지의 우편함으로 보내요. 받은 둥지는 팔아도 깃털을 받지 않아요.</p>
      <label className="mt-3 block">
        <span className="mb-1.5 block text-ui font-semibold">한마디</span>
        <input className="field" value={note} maxLength={40} onChange={(e) => setNote(e.target.value)} placeholder="놀러 와 줘서 고마워요" />
      </label>
      <p className="mt-4 mb-1.5 text-ui font-semibold">받을 둥지</p>
      {!homes ? (
        <p className="py-6 text-center text-ui text-dim">이웃을 찾는 중</p>
      ) : homes.length === 0 ? (
        <p className="rounded-xl bg-glass px-4 py-4 text-ui text-dim">아직 선물할 이웃이 없어요. 이웃 칸에서 놀러 가 보세요.</p>
      ) : (
        <ul className="space-y-1.5" role="radiogroup" aria-label="받을 둥지">
          {homes.slice(0, 20).map((h) => (
            <li key={h.slug}>
              <button type="button" role="radio" aria-checked={to === h.slug} onClick={() => setTo(h.slug)} className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl px-4 text-left ${to === h.slug ? "bg-glass-raised ring-2 ring-foreground" : "bg-glass"}`}>
                <Icon name="home" className="size-5 shrink-0 text-dim" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold">{h.name}</span>
                  <span className="block truncate text-aside text-dim">{h.who}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

// ── 사진 액자 ────────────────────────────────────────────────────

/** 고른 사진을 긴 변 640px JPEG 로 줄인다(보통 60~120KB). */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("사진을 줄이지 못했어요"))), "image/jpeg", 0.82));
}

export function PhotoSheet({ home, itemId, actions, onHome, onClose }: { home: HomeView; itemId: string; actions: HomeActions; onHome: (h: HomeView) => void; onClose: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const v = home.photos[itemId];
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const blob = await shrink(file);
      const res = await fetch(`/api/items/${itemId}/photo`, { method: "PUT", headers: { "content-type": "image/jpeg", "x-dungji": "1" }, body: blob, credentials: "same-origin" });
      const json = (await res.json()) as HomeResponse & { message?: string };
      if (!res.ok) throw new ApiError(res.status, "photo", json.message ?? "넣지 못했어요.");
      onHome(json.home);
      toast.show("액자에 사진을 넣었어요");
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "사진을 넣지 못했어요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open onClose={onClose} title="사진 액자">
      <div className="grid place-items-center rounded-xl bg-glass p-4">
        {typeof v === "number" ? (
          <img src={`/api/photos/${itemId}?v=${v}`} alt="액자 속 우리 사진" className="max-h-64 rounded-md object-contain" />
        ) : (
          <p className="py-10 text-body text-dim">아직 빈 액자예요</p>
        )}
      </div>
      <p className="mt-3 text-ui text-dim">사진은 우리 둘만 봐요. 놀러 온 이웃에게는 흐린 빛깔로만 보여요.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className={`btn btn-approve h-12 ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <Icon name="photo" className="size-[18px]" />
          {busy ? "넣는 중" : typeof v === "number" ? "다른 사진" : "사진 고르기"}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        <button type="button" className="btn btn-raised h-12" disabled={typeof v !== "number" || busy} onClick={() => void actions.act(`/items/${itemId}/photo`, undefined, "DELETE")}>
          사진 빼기
        </button>
      </div>
    </Sheet>
  );
}

// ── 도감 ────────────────────────────────────────────────────────

export function CollectionSheet({ onClose }: { onClose: () => void }) {
  const [col, setCol] = useState<CollectionView | null>(null);
  useEffect(() => {
    get<{ collection: CollectionView }>("/collection")
      .then((r) => setCol(r.collection))
      .catch(() => setCol({ keys: [], sets: [] }));
  }, []);
  const have = useMemo(() => new Set(col?.keys ?? []), [col]);
  const shelf = ITEMS.filter((i) => !i.limited || have.has(i.key));
  return (
    <Sheet open onClose={onClose} title={col ? `도감 ${have.size}/${shelf.length}` : "도감"}>
      {!col ? (
        <p className="py-10 text-center text-body text-dim">여는 중</p>
      ) : (
        <>
          <h3 className="mb-2 text-ui font-semibold">세트</h3>
          <p className="mb-2 text-aside text-dim">한 세트를 방에 다 놓으면 처음 한 번 깃털을 받고, 놓아 두는 동안 예쁨이 올라가요.</p>
          <ul className="space-y-2">
            {SETS.map((s) => {
              const st = col.sets.find((x) => x.key === s.key);
              return (
                <li key={s.key} className="rounded-xl bg-glass p-3">
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 text-body font-semibold">{s.name}</p>
                    {st?.claimed ? <span className="text-aside text-dim">모았어요</span> : <Feathers n={s.reward} className="text-aside" />}
                  </div>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {s.items.map((k) => (
                      <li key={k} title={itemDef(k)?.name} className={`rounded-lg bg-well p-1 ${have.has(k) ? "" : "opacity-40 grayscale"}`}>
                        <ItemThumb itemKey={k} className="h-11 w-12" />
                        <span className="sr-only">
                          {itemDef(k)?.name} {have.has(k) ? "모음" : "아직"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
          <h3 className="mt-5 mb-2 text-ui font-semibold">모은 물건</h3>
          <ul className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
            {shelf.map((d) => (
              <li key={d.key} className="flex flex-col items-center rounded-lg bg-glass p-1.5 text-center" title={d.name}>
                <span className={have.has(d.key) ? "" : "opacity-25 brightness-0"}>
                  <ItemThumb itemKey={d.key} className="h-11 w-12" />
                </span>
                <span className={`mt-0.5 line-clamp-1 text-meta ${have.has(d.key) ? "" : "text-faint"}`}>{have.has(d.key) ? d.name : "?"}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}

// ── 연대기 ──────────────────────────────────────────────────────

/** 연대기에 남긴 방을 작게(그때의 물건, 사람 없이) */
function PastRoom({ entry, home }: { entry: ChronicleEntry; home: HomeView }) {
  const room = entry.room!;
  const view: HomeView = useMemo(
    () => ({
      ...home,
      size: room.size,
      wallpaper: room.wallpaper,
      floor: room.floor,
      dirt: [],
      traces: [],
      photos: {},
      anniversary: entry.kind === "anniv" ? "기념일" : null,
      cleanliness: 100,
      items: room.items.map((i, k) => ({ id: `${entry.id}-${k}`, key: i.key, place: "room" as const, x: i.x, y: i.y, turn: i.turn, wall: i.wall })),
    }),
    [entry, home, room],
  );
  const now = useMemo(() => new Date(entry.at), [entry.at]);
  return (
    <div className="pointer-events-none mt-2 overflow-hidden rounded-lg bg-[#CFE6EF] px-2 pt-2" style={{ contentVisibility: "auto", containIntrinsicSize: "240px" }}>
      <Room home={view} phase="day" now={now} label={`${entry.title} 때의 방`} />
    </div>
  );
}

export function ChronicleSheet({ home, onClose }: { home: HomeView; onClose: () => void }) {
  const toast = useToast();
  const [list, setList] = useState<ChronicleEntry[] | null>(null);
  const [title, setTitle] = useState("");
  const load = () =>
    get<{ chronicle: ChronicleEntry[] }>("/chronicle")
      .then((r) => setList(r.chronicle))
      .catch(() => setList([]));
  useEffect(() => {
    void load();
  }, []);
  return (
    <Sheet open onClose={onClose} title="우리의 연대기">
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await post("/chronicle", { title });
            setTitle("");
            toast.show("오늘의 방을 남겼어요");
            void load();
          } catch (err) {
            toast.show(err instanceof ApiError ? err.message : "남기지 못했어요.");
          }
        }}
      >
        <input className="field min-w-0 flex-1" value={title} maxLength={30} onChange={(e) => setTitle(e.target.value)} placeholder="오늘의 방에 붙일 말" aria-label="오늘의 방에 붙일 말" />
        <button type="submit" className="btn btn-approve h-12 shrink-0 px-4" disabled={!title.trim()}>
          남기기
        </button>
      </form>
      <p className="mt-1.5 text-aside text-dim">하루에 한 번, 지금의 방을 그대로 남겨요.</p>
      {!list ? (
        <p className="py-10 text-center text-body text-dim">여는 중</p>
      ) : (
        <ol className="mt-4 space-y-4 border-l-2 border-edge pl-4">
          {list.map((e) => (
            <li key={e.id} className="relative">
              <span className="absolute top-1.5 -left-[23px] size-3 rounded-full border-2 border-background bg-foreground/70" aria-hidden />
              <p className="text-aside text-dim">{stamp(e.at)}</p>
              <p className="text-body font-semibold">{e.title}</p>
              {e.room && <PastRoom entry={e} home={home} />}
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  );
}

// ── 둥지 떠나기 ──────────────────────────────────────────────────

export function LeaveSheet({ home, me, onMe, onClose }: { home: HomeView; me: Me; onMe: (m: Me | null) => void; onClose: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [diary, setDiary] = useState<"keep" | "delete">("keep");
  const [name, setName] = useState("새 둥지");
  const partner = home.members.find((m) => m.id !== me.id);
  return (
    <Sheet
      open
      onClose={onClose}
      title="둥지 떠나기"
      footer={
        <button
          type="button"
          className="btn btn-refuse h-12 w-full"
          onClick={async () => {
            const ok = await confirm({ title: `${josa(home.name, "을", "를")} 떠날까요?`, detail: "떠나면 이 둥지에 다시 들어오려면 새 초대 코드가 있어야 해요.", verb: "떠나기" });
            if (!ok) return;
            try {
              const r = await api<{ me: Me }>("POST", "/me/leave", { diary, homeName: name });
              onMe(r.me);
              location.href = `/h/${r.me.home}`;
            } catch (e) {
              toast.show(e instanceof ApiError ? e.message : "떠나지 못했어요.");
            }
          }}
        >
          떠나기
        </button>
      }
    >
      <div className="space-y-3 text-body">
        <p>
          둥지(방, 물건, 깃털, 연대기)는 {partner ? `${partner.name}님에게` : "남는 사람에게"} 그대로 남아요. 나는 새 둥지에서 다시 시작하고, 내 옷과 옷장은 가져가요.
        </p>
        <fieldset className="rounded-xl bg-glass p-3">
          <legend className="sr-only">내가 쓴 일기</legend>
          <p className="mb-2 text-ui font-semibold">내가 쓴 일기와 댓글</p>
          {(
            [
              ["keep", "둥지에 남기기", "남는 사람이 계속 볼 수 있어요"],
              ["delete", "지우기", "내가 쓴 것만 지워요. 되돌릴 수 없어요"],
            ] as const
          ).map(([k, label, hint]) => (
            <label key={k} className="flex min-h-[48px] items-center gap-3">
              <input type="radio" name="diary" className="size-5 accent-[var(--foreground)]" checked={diary === k} onChange={() => setDiary(k)} />
              <span>
                <span className="block font-medium">{label}</span>
                <span className="block text-aside text-dim">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className="block">
          <span className="mb-1.5 block text-ui font-semibold">새 둥지 이름</span>
          <input className="field" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
        </label>
      </div>
    </Sheet>
  );
}

// ── jarvis 밖에서 들어오기 ───────────────────────────────────────

/** jarvis 로 들어온 사람이 아이디와 비밀번호를 정한다(다시 정할 때도 같다). 정하면 jarvis 없이 둥지 주소에서 들어온다. */
export function OutsideSheet({ me, onMe, onClose }: { me: Me; onMe: (m: Me | null) => void; onClose: () => void }) {
  const toast = useToast();
  const form = useId();
  const [login, setLogin] = useState(me.hasLogin ? me.login : "");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError("");
    if (pw.length < 8) return setError("비밀번호는 8자 이상으로 정해 주세요.");
    if (pw !== pw2) return setError("두 비밀번호가 달라요.");
    setSaving(true);
    try {
      const id = login.trim().toLowerCase();
      const r = await put<{ me: Me }>("/me/login", { login: id, pw: await hashPassword(id, pw) });
      onMe(r.me);
      toast.show(`정했어요. ${OUTSIDE_HOST} 에서 들어와요`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "정하지 못했어요. 다시 해 주세요.");
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="jarvis 밖에서 들어오기"
      footer={
        <button type="submit" form={form} className="btn btn-approve h-12 w-full" disabled={saving}>
          {saving ? "정하는 중" : "정하기"}
        </button>
      }
    >
      <form id={form} onSubmit={save} className="space-y-4">
        <p className="text-ui text-dim">
          여기서 정한 아이디와 비밀번호로 {OUTSIDE_HOST} 에서 이 둥지에 들어와요. jarvis 에서는 지금처럼 바로 열려요.
        </p>
        <div>
          <label htmlFor={`${form}-id`} className="mb-1.5 block text-ui font-semibold">
            아이디
          </label>
          <input
            id={`${form}-id`}
            className="field"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            aria-describedby={`${form}-id-hint`}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            pattern="[a-zA-Z0-9_]{3,20}"
            required
          />
          <p id={`${form}-id-hint`} className="mt-1 text-aside text-dim">
            영어 소문자, 숫자, 밑줄(_)로 3~20자
          </p>
        </div>
        <div>
          <label htmlFor={`${form}-pw`} className="mb-1.5 block text-ui font-semibold">
            비밀번호
          </label>
          <input id={`${form}-pw`} className="field" type="password" value={pw} onChange={(e) => setPw(e.target.value)} aria-describedby={`${form}-pw-hint`} autoComplete="new-password" required />
          <p id={`${form}-pw-hint`} className="mt-1 text-aside text-dim">
            8자 이상
          </p>
        </div>
        <div>
          <label htmlFor={`${form}-pw2`} className="mb-1.5 block text-ui font-semibold">
            비밀번호 한 번 더
          </label>
          <input id={`${form}-pw2`} className="field" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" required />
        </div>
        {error && (
          <p className="text-ui text-reject" role="alert">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
}
