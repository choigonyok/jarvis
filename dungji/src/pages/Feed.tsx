// 이웃 탭의 '피드': 블라썸 사람들이 사진(1~4장)과 글을 올리고, 댓글(한 겹)과 좋아요를 단다(서버는 worker/posts.ts).
// 사진이 주인공인 인스타그램식 한 줄: 위에 얼굴·이름·블라썸, 가운데 사진(옆으로 넘기고, 두 번 누르면 좋아요),
// 아래 하트·댓글 단추, 좋아요 수, 이름과 글, '댓글 N개 모두 보기', 때. 얼굴은 그 사람의 캐릭터 얼굴이고, 이름을 누르면
// 그 사람의 사진 격자(프로필)와 그 블라썸에 놀러 가는 길이 뜬다.
// 글자 도우미(글자 수·주소 찾기·숫자 줄임)와 게시물·댓글·좋아요의 짜임은 Bluesky social-app(MIT, Copyright 2023–2026
// Bluesky Social PBC, public/licenses.html)에서 옮겼다(src/feed/text.ts).

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { HomeView, Member, PostAuthor, PostPage, PostThread, PostView, Privacy } from "../../shared/api";
import { compactCount, detectLinks, graphemes } from "../feed/text";
import { ApiError, del, get, post, put, sendForm } from "../lib/api";
import { josa } from "../lib/josa";
import { go } from "../lib/router";
import { ago } from "../lib/time";
import { useToast } from "../lib/toast";
import { useConfirm } from "../ui/confirm";
import { Icon } from "../ui/icons";
import { MoreMenu } from "../ui/menu";
import { Sheet } from "../ui/sheet";
import { Face } from "./home-parts";

const CAPTION_MAX = 500;
const COMMENT_MAX = 300;
const PHOTOS_MAX = 4;
const photoUrl = (id: string, i: number) => `/api/posts/${encodeURIComponent(id)}/photos/${i}`;

// ── 여러 곳이 함께 보는 고침(좋아요·댓글 수·지운 것) ───────────────

type Patch = Partial<Pick<PostView, "likes" | "liked" | "replies">> | null;
const PatchCtx = createContext<{ patches: Record<string, Patch>; patch: (id: string, p: Patch) => void }>({ patches: {}, patch: () => undefined });

function usePatchedWith(posts: PostView[] | null, patches: Record<string, Patch>) {
  return useMemo(() => posts?.filter((p) => patches[p.id] !== null).map((p) => (patches[p.id] ? { ...p, ...patches[p.id] } : p)) ?? null, [posts, patches]);
}
const usePatched = (posts: PostView[] | null) => usePatchedWith(posts, useContext(PatchCtx).patches);

/** 다음 쪽: 지금 목록의 마지막 게시물(때와 id) 앞 */
const cursor = (list: PostView[]) => {
  const last = list[list.length - 1];
  return `before=${last.at}&beforeId=${encodeURIComponent(last.id)}`;
};

/** 누가 내 게시물을 보는지: 우리 블라썸에 놀러 올 수 있는 사람과 같다 */
const AUDIENCE: Record<Privacy, string> = {
  all: "이웃 누구나 봐요",
  neighbors: "먼저 놀러 온 이웃만 봐요",
  none: "둘만 지내는 블라썸이라 우리만 봐요",
};

/** 좋아요 켜고 끄기(화면은 먼저 바꾸고, 안 되면 되돌린다). on 을 주면 그 상태로만(두 번 눌러 좋아요는 켜기만). */
function useLike() {
  const toast = useToast();
  const { patch } = useContext(PatchCtx);
  return async (p: PostView, on = !p.liked) => {
    if (on === p.liked) return;
    patch(p.id, { liked: on, likes: p.likes + (on ? 1 : -1) });
    try {
      const r = await (on ? put<{ likes: number; liked: boolean }>(`/posts/${p.id}/like`) : del<{ likes: number; liked: boolean }>(`/posts/${p.id}/like`));
      patch(p.id, r);
    } catch (err) {
      patch(p.id, { liked: p.liked, likes: p.likes });
      toast.show(err instanceof ApiError ? err.message : "좋아요를 누르지 못했어요.");
    }
  };
}

type FeedSheet = { kind: "new" } | { kind: "comments"; id: string; focus?: boolean } | { kind: "post"; id: string } | { kind: "author"; author: PostAuthor };
type Open = { comments: (id: string, focus?: boolean) => void; post: (id: string) => void; author: (a: PostAuthor) => void };

// ── 피드 칸 ─────────────────────────────────────────────────────

export function FeedPanel({ home, mine, openPost, onPostClosed }: { home: HomeView; mine?: Member; openPost?: string | null; onPostClosed?: () => void }) {
  const toast = useToast();
  const [posts, setPosts] = useState<PostView[] | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [patches, setPatches] = useState<Record<string, Patch>>({});
  // 떠 있는 시트는 하나: 새 게시물, 댓글, 게시물 하나, 한 사람의 사진들. 서로 오가면 바꿔 연다.
  const [sheet, setSheet] = useState<FeedSheet | null>(openPost ? { kind: "comments", id: openPost } : null);
  const patch = useCallback((id: string, p: Patch) => setPatches((all) => ({ ...all, [id]: p === null ? null : { ...all[id], ...p } })), []);
  const ctx = useMemo(() => ({ patches, patch }), [patches, patch]);
  const shown = usePatchedWith(posts, patches);
  const audience = AUDIENCE[home.privacy ?? "all"];

  useEffect(() => {
    get<PostPage>("/posts")
      .then((r) => {
        setPosts(r.posts);
        setMore(r.more);
      })
      .catch(() => setPosts([]));
  }, []);
  useEffect(() => {
    if (openPost) setSheet({ kind: "comments", id: openPost });
  }, [openPost]);
  const closeSheet = useCallback(() => {
    setSheet((s) => {
      if (s?.kind === "comments") onPostClosed?.();
      return null;
    });
  }, [onPostClosed]);

  async function older() {
    if (!posts?.length || loading) return;
    setLoading(true);
    try {
      const r = await get<PostPage>(`/posts?${cursor(posts)}`);
      setPosts([...posts, ...r.posts]);
      setMore(r.more);
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "더 불러오지 못했어요.");
    } finally {
      setLoading(false);
    }
  }

  const open: Open = {
    comments: (id, focus) => setSheet({ kind: "comments", id, focus }),
    post: (id) => setSheet({ kind: "post", id }),
    author: (author) => setSheet({ kind: "author", author }),
  };

  return (
    <PatchCtx.Provider value={ctx}>
      <div className="feed">
        <button type="button" className="feed-new focus-ring" onClick={() => setSheet({ kind: "new" })}>
          {mine && <Face member={mine} size={40} />}
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-body font-semibold">오늘의 우리 블라썸을 올려요</span>
            <span className="block text-aside text-dim">사진과 한마디, {audience}</span>
          </span>
          <span className="feed-new-plus" aria-hidden>
            <Icon name="plus" className="size-5" />
          </span>
        </button>
        {shown === null ? (
          <div className="post-card h-[420px]" aria-busy="true" />
        ) : shown.length === 0 ? (
          <p className="feed-empty">아직 피드가 비어 있어요. 우리 블라썸의 오늘을 첫 사진으로 올려 보세요.</p>
        ) : (
          <ul className="feed-list" aria-label="피드">
            {shown.map((p) => (
              <li key={p.id}>
                <PostCard post={p} open={open} />
              </li>
            ))}
          </ul>
        )}
        {more && (
          <button type="button" className="btn btn-raised w-full" disabled={loading} onClick={() => void older()}>
            {loading ? "불러오는 중" : "지난 게시물 더 보기"}
          </button>
        )}
      </div>
      {sheet?.kind === "new" && (
        <NewPostSheet
          me={mine}
          audience={audience}
          onPosted={(p) => {
            setPosts((list) => [p, ...(list ?? [])]);
            setSheet(null);
            toast.show("피드에 올렸어요");
          }}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === "comments" && <CommentsSheet key={sheet.id} id={sheet.id} me={mine} focus={sheet.focus} onAuthor={open.author} onClose={closeSheet} />}
      {sheet?.kind === "post" && <PostSheet key={sheet.id} id={sheet.id} open={open} onClose={closeSheet} />}
      {sheet?.kind === "author" && <AuthorSheet key={sheet.author.id} author={sheet.author} onOpen={open.post} onClose={closeSheet} />}
    </PatchCtx.Provider>
  );
}

// ── 게시물 하나 ──────────────────────────────────────────────────

/** 글 안의 주소는 링크로(새 창, 따라가지 않게 표시) */
function Linked({ text }: { text: string }) {
  return (
    <>
      {detectLinks(text).map((p, i) =>
        typeof p === "string" ? (
          p
        ) : (
          <a key={i} href={p.link} target="_blank" rel="noopener noreferrer nofollow ugc" className="post-link">
            {p.link.replace(/^https?:\/\//, "")}
          </a>
        ),
      )}
    </>
  );
}

/** 이름 다음에 이어지는 글. 길면 두 줄로 접고 '더 보기'. */
function Caption({ name, text, onAuthor }: { name: string; text: string; onAuthor: () => void }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) setLong(el.scrollHeight > el.clientHeight + 2);
  }, [text]);
  return (
    <div className="post-caption">
      <p ref={ref} className={`selectable${open ? "" : " is-clamped"}`}>
        <button type="button" className="post-caption-name focus-ring" onClick={onAuthor}>
          {name}
        </button>{" "}
        <Linked text={text} />
      </p>
      {long && !open && (
        <button type="button" className="post-more focus-ring" onClick={() => setOpen(true)}>
          더 보기
        </button>
      )}
    </div>
  );
}

/** 사진들: 옆으로 넘기고(점과 1/3), 두 번 누르면 좋아요와 가운데에 하트가 한 번 핀다. 틀의 비율은 첫 사진을 따른다. */
function Photos({ post: p, onLike }: { post: PostView; onLike: () => void }) {
  const [at, setAt] = useState(0);
  const [burst, setBurst] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const tap = useRef<{ t: number; x: number; y: number } | null>(null);
  const [w, h] = p.photos[0] ?? [1, 1];
  const n = p.photos.length;
  const step = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: "smooth" });
  return (
    <div className="post-photos" style={{ aspectRatio: `${w} / ${h}` }}>
      <div
        ref={strip}
        className="post-strip"
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
        onPointerUp={(e) => {
          const last = tap.current;
          if (last && e.timeStamp - last.t < 320 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 24) {
            tap.current = null;
            onLike();
            setBurst((b) => b + 1);
          } else tap.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
        }}
      >
        {p.photos.map(([pw, ph], i) => (
          <img
            key={i}
            src={photoUrl(p.id, i)}
            width={pw}
            height={ph}
            alt={n > 1 ? `${p.author.name}님의 사진 ${n}장 중 ${i + 1}번째` : `${p.author.name}님의 사진`}
            loading={i === 0 ? "eager" : "lazy"}
            decoding="async"
            draggable={false}
          />
        ))}
      </div>
      {burst > 0 && (
        <span key={burst} className="post-burst" aria-hidden onAnimationEnd={() => setBurst(0)}>
          <Icon name="heart" className="size-24" />
        </span>
      )}
      {n > 1 && (
        <>
          <span className="tnum post-count" aria-hidden>
            {at + 1}/{n}
          </span>
          {at > 0 && (
            <button type="button" className="post-step is-prev focus-ring" onClick={() => step(at - 1)} aria-label="앞 사진">
              <Icon name="back" className="size-4" />
            </button>
          )}
          {at < n - 1 && (
            <button type="button" className="post-step is-next focus-ring" onClick={() => step(at + 1)} aria-label="다음 사진">
              <Icon name="forward" className="size-4" />
            </button>
          )}
          <span className="post-dots" aria-hidden>
            {p.photos.map((_, i) => (
              <span key={i} className={i === at ? "is-on" : undefined} />
            ))}
          </span>
        </>
      )}
    </div>
  );
}

/** ⋯ 안의 일: 신고, 그 블라썸 막기, 지우기. 신고는 까닭을 적는 칸을 연다. */
function usePostMenu(p: PostView, kind: "게시물" | "댓글", onDeleted?: () => void) {
  const toast = useToast();
  const confirm = useConfirm();
  const { patch } = useContext(PatchCtx);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const a = p.author;

  async function remove() {
    const ok = await confirm({
      title: `이 ${kind}을 지울까요?`,
      detail: !a.mine ? `${a.name}님이 단 댓글이 사라져요. 되돌릴 수 없어요.` : kind === "게시물" ? "사진과 달린 댓글도 함께 사라져요. 되돌릴 수 없어요." : "되돌릴 수 없어요.",
      verb: "지우기",
    });
    if (!ok) return;
    try {
      await del(`/posts/${p.id}`);
      patch(p.id, null);
      onDeleted?.();
      toast.show(`${kind}을 지웠어요`);
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "지우지 못했어요.");
    }
  }

  async function block() {
    if (!(await confirm({ title: `${josa(a.home, "을", "를")} 막을까요?`, detail: "서로의 게시물이 보이지 않고, 그 블라썸 사람은 우리 블라썸에 놀러 오지 못해요. 설정에서 풀 수 있어요.", verb: "막기" }))) return;
    try {
      await post("/blocks", { slug: a.slug });
      patch(p.id, null);
      toast.show(`${josa(a.home, "을", "를")} 막았어요. 다시 열면 그 블라썸 게시물이 사라져요`);
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "막지 못했어요.");
    }
  }

  async function report(e: FormEvent) {
    e.preventDefault();
    try {
      await post("/reports", { kind: "post", target: p.id, reason });
      setReporting(false);
      setReason("");
      toast.show("신고했어요. 운영자가 읽어요");
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "신고하지 못했어요.");
    }
  }

  const items = [
    ...(!a.mine ? [{ label: "신고하기", run: () => setReporting(true) }] : []),
    ...(!a.ours ? [{ label: `${a.home} 막기`, run: () => void block(), danger: true }] : []),
    ...(p.canDelete ? [{ label: `이 ${kind} 지우기`, run: () => void remove(), danger: true }] : []),
  ];
  const form = reporting ? (
    <form onSubmit={report} className="post-report">
      <input className="field h-11" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} autoFocus aria-label="신고하는 까닭" placeholder="무엇이 문제인가요? 운영자가 읽어요" />
      <button className="btn btn-refuse h-11 shrink-0 px-4" disabled={!reason.trim()}>
        신고
      </button>
    </form>
  ) : null;
  return { items, form };
}

function PostCard({ post: p, open, onDeleted }: { post: PostView; open: Open; onDeleted?: () => void }) {
  const like = useLike();
  const a = p.author;
  const { items, form } = usePostMenu(p, "게시물", onDeleted);
  return (
    <article className="post-card" aria-label={`${a.name}님의 게시물`}>
      <header className="post-head">
        <button type="button" className="post-face focus-ring" onClick={() => open.author(a)} aria-label={`${a.name}님의 사진 모두 보기`}>
          <Face member={a} size={36} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="post-line">
            <button type="button" className="post-name focus-ring" onClick={() => open.author(a)}>
              {a.name}
            </button>
            <span className="post-time">{ago(p.at)}</span>
          </p>
          <p className="post-home">{a.ours ? "우리 블라썸" : a.home}</p>
        </div>
        <MoreMenu label={`${a.name}님의 게시물에 더 하기`} items={items} />
      </header>
      <Photos post={p} onLike={() => void like(p, true)} />
      <div className="post-actions">
        <button type="button" className={`post-act focus-ring${p.liked ? " is-liked" : ""}`} onClick={() => void like(p)} aria-pressed={p.liked} aria-label="좋아요">
          <Icon name="heart" className="size-[26px]" />
        </button>
        <button type="button" className="post-act focus-ring" onClick={() => open.comments(p.id, true)} aria-label="댓글 달기">
          <Icon name="chat" className="size-[25px]" />
        </button>
      </div>
      <div className="post-text">
        {p.likes > 0 && <p className="post-likes tnum">좋아요 {p.likes.toLocaleString("ko-KR")}개</p>}
        {p.body && <Caption name={a.name} text={p.body} onAuthor={() => open.author(a)} />}
        {p.replies > 0 && (
          <button type="button" className="post-all focus-ring" onClick={() => open.comments(p.id)}>
            댓글 {compactCount(p.replies)}개 모두 보기
          </button>
        )}
        {form}
      </div>
    </article>
  );
}

// ── 댓글(시트) ─────────────────────────────────────────────────

function CommentRow({ c, onAuthor, onDeleted }: { c: PostView; onAuthor: () => void; onDeleted?: () => void }) {
  const like = useLike();
  const { items, form } = usePostMenu(c, "댓글", onDeleted);
  return (
    <li className="comment">
      <button type="button" className="post-face focus-ring" onClick={onAuthor} aria-label={`${c.author.name}님의 사진 모두 보기`}>
        <Face member={c.author} size={32} />
      </button>
      <div className="min-w-0 flex-1">
        <p className="comment-text selectable">
          <button type="button" className="post-caption-name focus-ring" onClick={onAuthor}>
            {c.author.name}
          </button>{" "}
          <Linked text={c.body} />
        </p>
        <div className="comment-meta">
          <span>{ago(c.at)}</span>
          {c.likes > 0 && <span className="tnum">좋아요 {c.likes}개</span>}
          {items.length > 0 && <MoreMenu label={`${c.author.name}님의 댓글에 더 하기`} items={items} />}
        </div>
        {form}
      </div>
      <button type="button" className={`comment-like focus-ring${c.liked ? " is-liked" : ""}`} onClick={() => void like(c)} aria-pressed={c.liked} aria-label={`${c.author.name}님의 댓글 좋아요`}>
        <Icon name="heart" className="size-4" />
      </button>
    </li>
  );
}

function CommentComposer({ me, root, onPosted, autoFocus }: { me?: Member; root: PostView; onPosted: (t: PostThread) => void; autoFocus?: boolean }) {
  const toast = useToast();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const left = COMMENT_MAX - graphemes(body);
  // 댓글 단추로 열면 입력칸에 손이 간다: 시트가 한 프레임 뒤 자기에게 주는 초점보다 늦게
  useEffect(() => {
    if (!autoFocus) return;
    let b = 0;
    const a = requestAnimationFrame(() => (b = requestAnimationFrame(() => field.current?.focus())));
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
    };
  }, [autoFocus]);
  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy || !body.trim() || left < 0) return;
    setBusy(true);
    try {
      onPosted(await post<PostThread>("/posts", { body, parent: root.id }));
      setBody("");
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "댓글을 달지 못했어요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={send} className="comment-form">
      {me && <Face member={me} size={32} />}
      <input
        ref={field}
        className="comment-field"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={`${root.author.name}님에게 댓글 달기`}
        aria-label="댓글"
        enterKeyHint="send"
      />
      {left < 30 && (
        <span className={`tnum text-aside ${left < 0 ? "font-semibold text-reject" : "text-dim"}`} aria-live="polite">
          {left}
        </span>
      )}
      <button className="btn btn-approve h-11 shrink-0 px-4" disabled={busy || !body.trim() || left < 0}>
        게시
      </button>
    </form>
  );
}

function CommentsSheet({ id, me, focus, onAuthor, onClose }: { id: string; me?: Member; focus?: boolean; onAuthor: (a: PostAuthor) => void; onClose: () => void }) {
  const { patch } = useContext(PatchCtx);
  const [t, setT] = useState<PostThread | null>(null);
  const [error, setError] = useState<string | null>(null);
  const root = usePatched(t ? [t.post] : null)?.[0];
  const replies = usePatched(t?.replies ?? null);

  useEffect(() => {
    get<PostThread>(`/posts/${encodeURIComponent(id)}`)
      .then(setT)
      .catch((err) => setError(err instanceof ApiError ? err.message : "댓글을 불러오지 못했어요."));
  }, [id]);

  return (
    <Sheet
      open
      onClose={onClose}
      title="댓글"
      footer={
        root && (
          <CommentComposer
            me={me}
            root={root}
            autoFocus={focus}
            onPosted={(next) => {
              setT(next);
              patch(next.post.id, { replies: next.post.replies });
            }}
          />
        )
      }
    >
      {error ? (
        <p className="text-body text-dim">{error}</p>
      ) : !t ? (
        <div className="h-32" aria-busy="true" />
      ) : !root ? (
        <p className="text-body text-dim">지워진 게시물이에요.</p>
      ) : (
        <div>
          {root.body && (
            <div className="comment is-caption">
              <button type="button" className="post-face focus-ring" onClick={() => onAuthor(root.author)} aria-label={`${root.author.name}님의 사진 모두 보기`}>
                <Face member={root.author} size={32} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="comment-text selectable">
                  <button type="button" className="post-caption-name focus-ring" onClick={() => onAuthor(root.author)}>
                    {root.author.name}
                  </button>{" "}
                  <Linked text={root.body} />
                </p>
                <div className="comment-meta">{ago(root.at)}</div>
              </div>
            </div>
          )}
          {!replies?.length ? (
            <p className="comment-empty">아직 댓글이 없어요. 첫 댓글을 남겨 보세요.</p>
          ) : (
            <ul className="comments" aria-label={`댓글 ${replies.length}개`}>
              {replies.map((r) => (
                <CommentRow key={r.id} c={r} onAuthor={() => onAuthor(r.author)} onDeleted={() => patch(root.id, { replies: Math.max(0, root.replies - 1) })} />
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  );
}

// ── 게시물 하나(시트, 프로필 격자에서 연다) ───────────────────────

function PostSheet({ id, open, onClose }: { id: string; open: Open; onClose: () => void }) {
  const [t, setT] = useState<PostThread | null>(null);
  const [error, setError] = useState<string | null>(null);
  const p = usePatched(t ? [t.post] : null)?.[0];
  useEffect(() => {
    get<PostThread>(`/posts/${encodeURIComponent(id)}`)
      .then(setT)
      .catch((err) => setError(err instanceof ApiError ? err.message : "게시물을 불러오지 못했어요."));
  }, [id]);
  return (
    <Sheet open onClose={onClose} title="게시물">
      {error ? <p className="text-body text-dim">{error}</p> : !p ? <div className="h-80" aria-busy="true" /> : <PostCard post={p} open={open} onDeleted={onClose} />}
    </Sheet>
  );
}

// ── 한 사람의 사진들(프로필) ──────────────────────────────────────

function AuthorSheet({ author, onOpen, onClose }: { author: PostAuthor; onOpen: (id: string) => void; onClose: () => void }) {
  const toast = useToast();
  const [page, setPage] = useState<PostPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const posts = usePatched(page?.posts ?? null);
  const who = page?.author ?? author;

  useEffect(() => {
    get<PostPage>(`/posts?author=${encodeURIComponent(author.id)}`)
      .then(setPage)
      .catch((err) => setError(err instanceof ApiError ? err.message : "불러오지 못했어요."));
  }, [author.id]);

  async function older() {
    if (!page?.posts.length) return;
    try {
      const r = await get<PostPage>(`/posts?author=${encodeURIComponent(author.id)}&${cursor(page.posts)}`);
      setPage({ ...r, posts: [...page.posts, ...r.posts] });
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "더 불러오지 못했어요.");
    }
  }

  return (
    <Sheet open onClose={onClose} title={`${who.name}님`}>
      <div className="profile">
        <Face member={who} size={72} />
        <div className="min-w-0 flex-1">
          <p className="text-title font-semibold">{who.name}</p>
          <p className="truncate text-ui text-dim">{who.ours ? "우리 블라썸" : who.home}</p>
          {page?.author && <p className="tnum mt-0.5 text-ui">게시물 {page.author.count.toLocaleString("ko-KR")}</p>}
        </div>
        {!who.ours && (
          <button type="button" className="btn btn-approve h-11 shrink-0 px-3.5 text-ui" onClick={() => go(`/h/${who.slug}`)}>
            <Icon name="door" className="size-[18px]" />
            놀러 가기
          </button>
        )}
      </div>
      {error ? (
        <p className="mt-4 text-body text-dim">{error}</p>
      ) : posts === null ? (
        <div className="mt-4 h-40" aria-busy="true" />
      ) : posts.length === 0 ? (
        <p className="mt-4 text-body text-dim">아직 올린 사진이 없어요.</p>
      ) : (
        <ul className="grid-3" aria-label={`${who.name}님의 게시물`}>
          {posts.map((p) => (
            <li key={p.id}>
              <button type="button" className="grid-cell focus-ring" onClick={() => onOpen(p.id)} aria-label={`${ago(p.at)}에 올린 게시물${p.photos.length > 1 ? `, 사진 ${p.photos.length}장` : ""}`}>
                <img src={photoUrl(p.id, 0)} alt="" loading="lazy" decoding="async" />
                {p.photos.length > 1 && <Icon name="layers" className="grid-many size-[18px]" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {page?.more && (
        <button type="button" className="btn btn-raised mt-3 w-full" onClick={() => void older()}>
          더 보기
        </button>
      )}
    </Sheet>
  );
}

// ── 새 게시물(시트) ─────────────────────────────────────────────

type Picked = { blob: Blob; url: string; w: number; h: number };

/**
 * 고른 사진을 올릴 꼴로: 비율은 4:5(세로)~1.91:1(가로) 안으로 가운데를 잘라 맞추고, 긴 변을 1080px 로 줄여 JPEG(0.85)로.
 * 보통 150~400KB 다.
 */
async function prepare(file: File): Promise<Picked> {
  const bmp = await createImageBitmap(file);
  const r = Math.min(1.91, Math.max(0.8, bmp.width / bmp.height));
  let sw = bmp.width;
  let sh = bmp.height;
  if (sw / sh > r) sw = Math.round(sh * r);
  else sh = Math.round(sw / r);
  const k = Math.min(1, 1080 / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * k);
  canvas.height = Math.round(sh * k);
  canvas.getContext("2d")!.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("사진을 줄이지 못했어요"))), "image/jpeg", 0.85));
  return { blob, url: URL.createObjectURL(blob), w: canvas.width, h: canvas.height };
}

function NewPostSheet({ me, audience, onPosted, onClose }: { me?: Member; audience: string; onPosted: (p: PostView) => void; onClose: () => void }) {
  const toast = useToast();
  const [picked, setPicked] = useState<Picked[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const left = CAPTION_MAX - graphemes(body);
  const urls = useRef<string[]>([]);
  urls.current = picked.map((p) => p.url);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    const room = PHOTOS_MAX - picked.length;
    const list = [...files].filter((f) => f.type.startsWith("image/"));
    if (list.length > room) toast.show(`사진은 ${PHOTOS_MAX}장까지 올릴 수 있어요`);
    setReading(true);
    try {
      const next = await Promise.all(list.slice(0, room).map(prepare));
      setPicked((p) => [...p, ...next]);
    } catch {
      toast.show("이 사진은 열지 못했어요. 다른 사진을 골라 주세요.");
    } finally {
      setReading(false);
      if (input.current) input.current.value = "";
    }
  }

  async function send() {
    if (busy || !picked.length || left < 0) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("body", body);
      picked.forEach((p, i) => {
        form.append("photo", p.blob, `photo-${i}.jpg`);
        form.append("size", `${p.w},${p.h}`);
      });
      const r = await sendForm<{ post: PostView }>("/posts", form);
      onPosted(r.post);
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "올리지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="새 게시물"
      footer={
        <button type="button" className="btn btn-approve h-12 w-full" disabled={busy || reading || !picked.length || left < 0} onClick={() => void send()}>
          {busy ? "올리는 중" : picked.length ? "피드에 올리기" : "사진을 먼저 골라 주세요"}
        </button>
      }
    >
      <input ref={input} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="사진 파일" onChange={(e) => void pick(e.target.files)} />
      {picked.length === 0 ? (
        <button type="button" className="new-pick focus-ring" onClick={() => input.current?.click()} disabled={reading}>
          <Icon name="photo" className="size-8" />
          <span className="text-body font-semibold">{reading ? "사진을 여는 중" : "사진 고르기"}</span>
          <span className="text-aside text-dim">한 번에 {PHOTOS_MAX}장까지</span>
        </button>
      ) : (
        <ul className="new-strip" aria-label="고른 사진">
          {picked.map((p, i) => (
            <li key={p.url} className="new-thumb">
              <img src={p.url} alt={`고른 사진 ${i + 1}`} />
              <button type="button" className="new-remove focus-ring" aria-label={`사진 ${i + 1} 빼기`} onClick={() => setPicked((list) => list.filter((x) => x !== p))}>
                <Icon name="x" className="size-4" />
              </button>
            </li>
          ))}
          {picked.length < PHOTOS_MAX && (
            <li>
              <button type="button" className="new-add focus-ring" onClick={() => input.current?.click()} disabled={reading} aria-label="사진 더 고르기">
                <Icon name="plus" className="size-6" />
              </button>
            </li>
          )}
        </ul>
      )}
      <div className="new-caption">
        {me && <Face member={me} size={32} />}
        <textarea className="new-field" value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="한마디 남기기(없어도 돼요)" aria-label="게시물 글" />
      </div>
      <p className="mt-2 flex items-center gap-2 text-aside text-dim">
        <span className="min-w-0 flex-1">{audience}</span>
        {left <= 60 && <span className={`tnum ${left < 0 ? "font-semibold text-reject" : ""}`}>{left < 0 ? `${-left}자 넘었어요` : `${left}자 남음`}</span>}
      </p>
    </Sheet>
  );
}

/** 칸 안의 작은 칸 전환(이웃: 피드·놀러 가기·방명록) */
export function SubTabs<K extends string>({ items, value, onChange, label }: { items: [K, string, boolean?][]; value: K; onChange: (k: K) => void; label: string }): ReactNode {
  return (
    <div className="subtabs" role="tablist" aria-label={label}>
      {items.map(([k, name, dot]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} className={`subtab focus-ring${value === k ? " is-on" : ""}`} onClick={() => onChange(k)}>
          {name}
          {dot && (
            <span className="tab-dot is-inline">
              <span className="sr-only">새 글</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
