// 주제 집들이: 주마다 주제 하나("겨울 캠핑")로 꾸민 방을 내고, 다른 둥지들이 두 방 중 하나를 고른다.
// 고르는 사람은 남의 방을 여럿 보게 되고, 방의 물건을 누르면 이름·값·찜이 뜬다(가장 잘 팔리는 진열대).

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChronicleEntry, ContestEntryView, ContestView, HomeView, RoomSnapshot } from "../../shared/api";
import { itemDef } from "../../shared/catalog";
import { monthDay } from "../../shared/goods";
import { ApiError, get, post } from "../lib/api";
import { particle } from "../lib/josa";
import { useToast } from "../lib/toast";
import { Room } from "../room/Room";
import { Icon } from "../ui/icons";
import { Sheet } from "../ui/sheet";
import { InspectSheet } from "./more";

/** 저장해 둔 방 한 칸을 방 그림으로(물건을 누르면 살펴보기) */
export function SnapshotRoom({ base, room, label, onItem }: { base: HomeView; room: RoomSnapshot; label: string; onItem?: (key: string) => void }) {
  const view: HomeView = useMemo(
    () => ({
      ...base,
      size: room.size,
      wallpaper: room.wallpaper,
      floor: room.floor,
      dirt: [],
      traces: [],
      photos: {},
      presents: [],
      pets: [],
      anniversary: null,
      cleanliness: 100,
      owner: false,
      items: room.items.map((i, k) => ({ id: `snap-${k}`, key: i.key, place: "room" as const, x: i.x, y: i.y, turn: i.turn, wall: i.wall, ...(i.engrave ? { engrave: i.engrave } : {}) })),
    }),
    [base, room],
  );
  const now = useMemo(() => new Date(), []);
  return (
    <div className="overflow-hidden rounded-lg bg-[#CFE6EF] px-1.5 pt-1.5">
      <Room home={view} phase="day" now={now} label={label} onItem={onItem ? (it) => onItem(it.key) : undefined} />
    </div>
  );
}

type Tab = "vote" | "mine" | "rank";

export function ContestSheet({ home, onClose }: { home: HomeView; onClose: () => void }) {
  const toast = useToast();
  const [view, setView] = useState<ContestView | null>(null);
  const [tab, setTab] = useState<Tab>("vote");
  const [pair, setPair] = useState<{ a: ContestEntryView; b: ContestEntryView } | null | undefined>(undefined);
  const [inspect, setInspect] = useState<{ key: string; where: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    get<{ contest: ContestView }>("/contest")
      .then((r) => setView(r.contest))
      .catch(() => toast.show("집들이를 불러오지 못했어요."));
  }, [toast]);
  const nextPair = useCallback(() => {
    setPair(undefined);
    get<{ pair: { a: ContestEntryView; b: ContestEntryView } | null }>("/contest/pair")
      .then((r) => setPair(r.pair))
      .catch(() => setPair(null));
  }, []);
  useEffect(() => {
    load();
    nextPair();
  }, [load, nextPair]);

  async function vote(winner: ContestEntryView) {
    if (!pair || busy) return;
    setBusy(true);
    try {
      const r = await post<{ ok: boolean; rewards: { delta: number; reason: string }[] }>("/contest/vote", { a: pair.a.id, b: pair.b.id, winner: winner.id });
      if (r.rewards.length) toast.feathers(r.rewards[0].delta, "집들이 투표");
      else toast.show(`${winner.home}의 방을 골랐어요`);
      load();
      nextPair();
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "고르지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  const title = view ? `주제 집들이 · ${view.theme}` : "주제 집들이";
  return (
    <Sheet open onClose={onClose} title={title}>
      {view && (
        <p className="mb-3 text-ui text-dim">
          이번 주 주제는 <b className="font-semibold text-foreground">‘{view.theme}’</b>
          {particle(view.theme, "이에요", "예요")}. {monthDay(view.until)}까지 둘 중 더 마음에 드는 방을 골라 주세요. 하루 {10}번까지 고를 때마다 깃털 1개. 다음 주 월요일 아침에 1·2·3등에게 깃털과 트로피가 가요.
        </p>
      )}
      <div className="mb-3 flex gap-1 rounded-xl bg-well p-1" role="tablist" aria-label="집들이 칸">
        {(
          [
            ["vote", "고르기"],
            ["mine", "우리 출품"],
            ["rank", "순위"],
          ] as [Tab, string][]
        ).map(([k, name]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`btn h-11 min-h-0 flex-1 text-ui ${tab === k ? "btn-raised" : "text-dim"}`}>
            {name}
          </button>
        ))}
      </div>

      {tab === "vote" &&
        (pair === undefined ? (
          <p className="py-10 text-center text-body text-dim">방을 고르는 중</p>
        ) : pair === null ? (
          <div className="rounded-xl bg-glass px-4 py-6 text-center">
            <p className="text-body">지금은 고를 방이 더 없어요.</p>
            <p className="mt-1 text-aside text-dim">다른 커플이 방을 내면 다시 볼 수 있어요. 그사이 우리 방을 내거나 순위를 둘러보세요.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-approve h-11 text-ui" onClick={() => setTab("mine")}>
                우리 방 내기
              </button>
              <button type="button" className="btn btn-raised h-11 text-ui" onClick={() => setTab("rank")}>
                순위 보기
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {[pair.a, pair.b].map((e) => (
              <div key={e.id} className="rounded-xl bg-glass p-2.5">
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <div className="min-w-0">
                    <p className="truncate text-body font-semibold">{e.title}</p>
                    <p className="truncate text-aside text-dim">{e.home}</p>
                  </div>
                  <button type="button" className="btn btn-approve h-11 min-h-0 shrink-0 px-4 text-ui" disabled={busy} onClick={() => void vote(e)}>
                    <Icon name="heart" className="size-4" />이 방
                  </button>
                </div>
                <SnapshotRoom base={home} room={e.room} label={`${e.home}의 출품작 ${e.title}`} onItem={(key) => setInspect({ key, where: e.home })} />
              </div>
            ))}
            <p className="text-aside text-dim">방의 물건을 누르면 이름과 값이 뜨고 찜할 수 있어요.</p>
          </div>
        ))}

      {tab === "mine" && view && <MyEntry home={home} view={view} onSent={load} onInspect={(key) => setInspect({ key, where: home.name })} />}

      {tab === "rank" && view && (
        <div className="space-y-3">
          {view.top.length === 0 ? (
            <p className="rounded-xl bg-glass px-4 py-6 text-center text-body text-dim">아직 투표를 받은 방이 없어요. 출품작 {view.entries}개.</p>
          ) : (
            <ol className="space-y-2">
              {view.top.map((e, i) => (
                <li key={e.id} className={`rounded-xl p-2.5 ${e.mine ? "bg-glass-raised ring-1 ring-foreground" : "bg-glass"}`}>
                  <div className="mb-2 flex items-center gap-3 px-1">
                    <span className="tnum w-6 text-title font-semibold">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body font-semibold">{e.title}</p>
                      <p className="truncate text-aside text-dim">
                        {e.home}
                        {e.mine ? " · 우리" : ""} · 고른 사람 {e.wins}명
                      </p>
                    </div>
                  </div>
                  {i < 3 && <SnapshotRoom base={home} room={e.room} label={`${i + 1}등 ${e.title}`} onItem={(key) => setInspect({ key, where: e.home })} />}
                </li>
              ))}
            </ol>
          )}
          {view.last && (
            <div className="rounded-xl bg-glass p-3">
              <p className="text-ui font-semibold">지난주 ‘{view.last.theme}’</p>
              <ol className="mt-1 space-y-0.5">
                {view.last.top.map((e) => (
                  <li key={e.id} className="flex items-center gap-2 text-ui">
                    <Icon name="trophy" className="size-4 text-dim" />
                    {e.place}등 {e.home} · {e.title}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {inspect && (
        <InspectSheet
          keys={[inspect.key]}
          title={`${inspect.where}의 ${itemDef(inspect.key)?.name ?? "물건"}`}
          onClose={() => setInspect(null)}
        />
      )}
    </Sheet>
  );
}

function MyEntry({ home, view, onSent, onInspect }: { home: HomeView; view: ContestView; onSent: () => void; onInspect: (key: string) => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(view.mine?.title ?? "");
  const [source, setSource] = useState<string>("now");
  const [snaps, setSnaps] = useState<ChronicleEntry[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    get<{ chronicle: ChronicleEntry[] }>("/chronicle")
      .then((r) => setSnaps(r.chronicle.filter((c) => c.room && c.room.items.length >= 3).slice(0, 12)))
      .catch(() => setSnaps([]));
  }, []);
  const locked = Boolean(view.mine && view.mine.shown > 0);
  const preview: RoomSnapshot | null =
    source === "now"
      ? { size: home.size, wallpaper: home.wallpaper, floor: home.floor, items: home.items.filter((i) => i.place === "room").map((i) => ({ key: i.key, x: i.x, y: i.y, turn: i.turn, wall: i.wall, ...(i.engrave ? { engrave: i.engrave } : {}) })) }
      : (snaps.find((s) => s.id === source)?.room ?? null);
  return (
    <div className="space-y-3">
      {view.mine && (
        <div className="rounded-xl bg-glass p-2.5">
          <div className="mb-2 px-1">
            <p className="text-body font-semibold">이번 주 출품작: {view.mine.title}</p>
            <p className="text-aside text-dim">{view.mine.shown > 0 ? `${view.mine.shown}번 보였고 ${view.mine.wins}명이 골랐어요` : "아직 투표에 나오지 않았어요. 그 전까지는 바꿀 수 있어요."}</p>
          </div>
          <SnapshotRoom base={home} room={view.mine.room} label={`우리 출품작 ${view.mine.title}`} onItem={onInspect} />
        </div>
      )}
      {!locked && (
        <form
          className="space-y-3 rounded-xl bg-glass p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await post("/contest/entry", { title, ...(source === "now" ? {} : { chronicle: source }) });
              toast.show(view.mine ? "출품작을 바꿨어요" : "집들이에 방을 냈어요");
              onSent();
            } catch (err) {
              toast.show(err instanceof ApiError ? err.message : "내지 못했어요.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="text-body font-semibold">{view.mine ? "출품작 바꾸기" : `‘${view.theme}’에 우리 방 내기`}</p>
          <label className="block">
            <span className="mb-1.5 block text-ui font-semibold">이름</span>
            <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={20} placeholder={`예: ${view.theme}의 밤`} />
          </label>
          <div>
            <span className="mb-1.5 block text-ui font-semibold">어느 방</span>
            <div className="scroll-row -mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1" role="radiogroup" aria-label="낼 방">
              <button type="button" role="radio" aria-checked={source === "now"} onClick={() => setSource("now")} className={`h-11 shrink-0 rounded-full px-3.5 text-ui ${source === "now" ? "bg-glass-raised font-semibold ring-2 ring-foreground" : "bg-well"}`}>
                지금 방
              </button>
              {snaps.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={source === s.id} onClick={() => setSource(s.id)} className={`h-11 shrink-0 rounded-full px-3.5 text-ui ${source === s.id ? "bg-glass-raised font-semibold ring-2 ring-foreground" : "bg-well"}`}>
                  {s.title} · {new Date(s.at).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}
                </button>
              ))}
            </div>
          </div>
          {preview && <SnapshotRoom base={home} room={preview} label="낼 방" />}
          <button type="submit" className="btn btn-approve h-12 w-full" disabled={busy || !title.trim()}>
            <Icon name="trophy" className="size-[18px]" />
            {view.mine ? "이 방으로 바꾸기" : "이 방 내기"}
          </button>
          <p className="text-aside text-dim">연대기의 ‘오늘의 방’도 낼 수 있어요. 투표에 한 번 나오면 그 주에는 바꿀 수 없어요.</p>
        </form>
      )}
    </div>
  );
}
