// 이웃 칸: 위의 작은 칸 셋 - 피드(src/pages/Feed.tsx), 놀러 가기(다른 커플의 블라썸을 찾아 놀러 간다, 목록의 카드에는
// 그 방의 작은 그림), 우리 방명록(src/pages/Guestbook.tsx).

import { useEffect, useRef, useState } from "react";
import type { BestHome, HomeView, Me, Neighbor, RoomSnapshot } from "../../shared/api";
import { ApiError, get } from "../lib/api";
import { go, linkTo } from "../lib/router";
import { ago } from "../lib/time";
import { useToast } from "../lib/toast";
import { Icon } from "../ui/icons";
import { SnapshotRoom } from "./contest";
import { FeedPanel, SubTabs } from "./Feed";
import { GuestbookPanel } from "./Guestbook";

export type NeighborsView = "feed" | "find" | "guestbook";

export function NeighborsTab({
  home,
  me,
  view,
  onView,
  guestStamp,
  guestNew,
  post,
  onPostClosed,
}: {
  home: HomeView;
  me: Me;
  view: NeighborsView;
  onView: (v: NeighborsView) => void;
  guestStamp: number;
  /** 우리 방명록에 새 글(방명록 칸의 점) */
  guestNew: boolean;
  /** 알림으로 연 게시물(댓글) */
  post: string | null;
  onPostClosed: () => void;
}) {
  return (
    <div>
      <SubTabs
        label="이웃에서 볼 것"
        value={view}
        onChange={onView}
        items={[
          ["feed", "피드"],
          ["find", "놀러 가기"],
          ["guestbook", "방명록", guestNew && view !== "guestbook"],
        ]}
      />
      {view === "feed" && <FeedPanel home={home} mine={home.members.find((m) => m.id === me.id)} openPost={post} onPostClosed={onPostClosed} />}
      {view === "find" && <NeighborsPanel home={home} />}
      {view === "guestbook" && <GuestbookPanel home={home} me={me} stamp={guestStamp} />}
    </div>
  );
}

interface Visitor {
  slug: string;
  home: string;
  at: number;
  names: string[];
}

/** 목록 카드의 작은 방: 화면 가까이 왔을 때만 그린다(서른 개를 한꺼번에 그리지 않게). 링크 안이라 누를 수 없는 그림이다. */
function RoomPeek({ base, room, label }: { base: HomeView; room: RoomSnapshot; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setNear(true);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "240px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="pointer-events-none aspect-[5/4] w-28 shrink-0 overflow-hidden rounded-lg bg-[#CFE6EF] sm:w-32" inert aria-hidden>
      {near && <SnapshotRoom base={base} room={room} label={label} />}
    </div>
  );
}

export function NeighborsPanel({ home }: { home: HomeView }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [list, setList] = useState<Neighbor[] | null>(null);
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [best, setBest] = useState<BestHome[]>([]);

  useEffect(() => {
    const t = setTimeout(() => {
      get<{ neighbors: Neighbor[] }>(`/neighbors${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)
        .then((r) => setList(r.neighbors))
        .catch(() => setList([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    get<{ visitors: Visitor[] }>("/neighbors/visitors")
      .then((r) => setVisitors(r.visitors))
      .catch(() => undefined);
    get<{ best: BestHome[] }>("/neighbors/best")
      .then((r) => setBest(r.best))
      .catch(() => undefined);
  }, []);

  async function random() {
    try {
      const r = await get<{ slug: string }>("/neighbors/random");
      go(`/h/${r.slug}`);
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "놀러 갈 블라썸을 찾지 못했어요.");
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="mb-2 text-title font-semibold">이웃 블라썸에 놀러 가기</h2>
        <div className="flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">블라썸이나 사람 이름으로 찾기</span>
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-dim" />
            <input className="field pl-11" value={q} onChange={(e) => setQ(e.target.value)} placeholder="블라썸이나 사람 이름" maxLength={20} />
          </label>
          <button type="button" onClick={random} className="btn btn-approve shrink-0 px-3.5">
            <Icon name="shuffle" className="size-[18px]" />
            아무 블라썸이나
          </button>
        </div>
      </div>

      {best.length > 0 && !q && (
        <div>
          <h3 className="mb-2 text-body font-semibold">이번 주 하트를 많이 받은 블라썸</h3>
          <ol className="divide-y divide-edge-soft overflow-hidden rounded-xl bg-glass">
            {best.map((b, i) => (
              <li key={b.slug}>
                <a className="flex min-h-[56px] items-center gap-3 px-4 py-2" {...linkTo(`/h/${b.slug}`)}>
                  <span className="tnum w-5 shrink-0 text-center text-title font-semibold text-dim">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold">{b.name}</span>
                    <span className="block truncate text-aside text-dim">{b.members.join(", ")}</span>
                  </span>
                  <span className="tnum inline-flex shrink-0 items-center gap-1 text-ui">
                    <Icon name="heart" className="size-4 text-dim" />
                    {b.hearts}
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}

      {visitors.length > 0 && !q && (
        <div>
          <h3 className="mb-2 text-body font-semibold">우리 블라썸에 다녀간 이웃</h3>
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {visitors.map((v) => (
              <li key={v.slug} className="shrink-0">
                <a className="flex h-full min-w-[150px] flex-col rounded-xl bg-glass px-4 py-3" {...linkTo(`/h/${v.slug}`)}>
                  <span className=" text-read leading-tight font-semibold">{v.home}</span>
                  <span className="text-aside text-dim">
                    {v.names.join(", ")} {ago(v.at)}
                  </span>
                  <span className="mt-1 text-aside font-semibold text-foreground">답방 가기</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-body font-semibold">{q ? `'${q}' 찾은 블라썸` : "요즘 북적이는 블라썸"}</h3>
        {list === null ? (
          <div className="h-28 rounded-xl bg-glass" aria-busy="true" />
        ) : list.length === 0 ? (
          <p className="rounded-xl bg-glass px-4 py-4 text-body text-dim">{q ? "그런 이름의 블라썸이 없어요." : "아직 이웃이 없어요. 친구 커플에게 블라썸을 알려 주세요."}</p>
        ) : (
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {list.map((n) => (
              <li key={n.slug}>
                <a className="focus-ring flex gap-3 rounded-xl bg-glass p-3 transition-colors mouse:hover:bg-glass-raised" {...linkTo(`/h/${n.slug}`)}>
                  {n.room && <RoomPeek base={home} room={n.room} label={`${n.name}의 방`} />}
                  <div className="min-w-0 flex-1 py-0.5">
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 truncate text-heading leading-tight font-semibold">{n.name}</p>
                      <span className="shrink-0 pt-1 text-meta text-dim">{ago(n.activeAt)}</span>
                    </div>
                    <p className="truncate text-ui text-dim">{n.members.join(", ")}</p>
                    {n.intro && <p className="mt-1 line-clamp-2 text-body">{n.intro}</p>}
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-aside text-dim">
                      <span>놀러 온 이웃 {n.visits.toLocaleString("ko-KR")}</span>
                      <span className={n.cleanliness < 40 ? "text-caution" : ""}>{n.cleanliness < 40 ? "청소가 필요해 보여요" : `청결도 ${n.cleanliness}`}</span>
                    </p>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
