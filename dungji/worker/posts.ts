// 이웃 피드(이웃 탭의 '피드'): 블라썸 사람들이 사진(1~4장)과 글을 올리고, 그 아래 댓글(한 겹)과 좋아요를 단다.
//
// 누가 보는지는 그 블라썸에 놀러 갈 수 있는지와 같다(closedTo 와 같은 규칙): 모두에게 열린 블라썸의 것은 누구나,
// '이웃만'은 그 블라썸이 먼저 놀러 온 블라썸만, '둘만'은 둘만 본다. 어느 쪽이든 막았으면 서로의 것이 보이지 않는다.
// 사진도 같은 규칙으로 내준다(로그인한 사람에게만, 볼 수 있는 게시물의 것만).
// 게시물은 사람의 것이라 블라썸 이름·주소는 읽을 때 글쓴이의 지금 블라썸에서 가져온다.
// 게시물·댓글의 짜임과 좋아요 세기는 Bluesky social-app(MIT, public/licenses.html)의 원글·답글·좋아요를 따랐다.

import type { Context, Hono } from "hono";
import type { PostAuthor, PostPage, PostThread, PostView } from "../shared/api";
import { readLook } from "../shared/look";
import { UNNAMED } from "../shared/news";
import { dayKey } from "../shared/rules";
import type { AppEnv, Helpers } from "./index";
import { tellOne } from "./push";
import { fail, josa, newId, text } from "./util";
import { channelOf } from "./webpush";

type C = Context<AppEnv>;

/** 게시물 글(사진 설명)과 댓글의 길이(글자 수, 그림 글자는 한 자) */
export const CAPTION_MAX = 500;
export const COMMENT_MAX = 300;
/** 게시물 하나의 사진 수, 사진 한 장의 크기 한도(화면이 긴 변 1080px 로 줄여 보낸다) */
export const PHOTOS_MAX = 4;
const PHOTO_BYTES = 1_500_000;
/** 한 번에 읽는 게시물 수 */
const PAGE = 20;
/** 하루에 올리는 게시물·댓글 수 */
const DAILY = { post: 20, reply: 60 };

/**
 * 글쓴이의 블라썸(c)을 보는 사람의 블라썸(?1)이 볼 수 있나. ?1 = 보는 사람의 블라썸 id.
 * 우리 블라썸이거나, 막은 사이가 아니고 모두에게 열렸거나 이웃만인데 그 블라썸이 먼저 놀러 왔다.
 */
const VISIBLE = `(c.id = ?1 OR (
  (c.privacy = 'all' OR (c.privacy = 'neighbors' AND EXISTS (
    SELECT 1 FROM visits vi JOIN users vu ON vu.id = vi.visitor_id WHERE vi.home_id = ?1 AND vu.couple_id = c.id)))
  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.couple_id = ?1 AND b.blocked_id = c.id) OR (b.couple_id = c.id AND b.blocked_id = ?1))))`;

/** 게시물과 글쓴이를 함께 읽는 열. ?2 = 보는 사람 id(좋아요를 눌렀나). */
const COLS = `p.id, p.author_id, p.parent_id, p.body, p.media, p.at, p.replies, p.likes,
  u.name, u.named, u.look, u.couple_id,
  (SELECT COUNT(*) FROM users u2 WHERE u2.couple_id = u.couple_id AND u2.created_at < u.created_at) AS idx,
  c.name AS home, c.slug,
  EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?2) AS liked`;
const FROM = "FROM posts p JOIN users u ON u.id = p.author_id JOIN couples c ON c.id = u.couple_id";

interface Row {
  id: string;
  author_id: string;
  parent_id: string | null;
  body: string;
  media: string;
  at: number;
  replies: number;
  likes: number;
  name: string;
  named: number;
  look: string | null;
  couple_id: string;
  idx: number;
  home: string;
  slug: string;
  liked: number;
}

interface Viewer {
  id: string;
  couple_id: string;
}

function authorOf(r: Pick<Row, "author_id" | "name" | "named" | "look" | "couple_id" | "idx" | "home" | "slug">, v: Viewer): PostAuthor {
  return {
    id: r.author_id,
    name: r.named ? r.name : UNNAMED,
    look: readLook(r.look, r.idx, r.author_id),
    home: r.home,
    slug: r.slug,
    mine: r.author_id === v.id,
    ours: r.couple_id === v.couple_id,
  };
}

function mediaOf(json: string): [number, number][] {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? (v.filter((x) => Array.isArray(x) && x.length === 2) as [number, number][]) : [];
  } catch {
    return [];
  }
}

/** rootAuthor: 댓글이면 게시물을 올린 사람(게시물 주인은 그 아래 댓글을 지울 수 있다) */
function viewOf(r: Row, v: Viewer, rootAuthor?: string): PostView {
  return {
    id: r.id,
    author: authorOf(r, v),
    body: r.body,
    photos: mediaOf(r.media),
    at: r.at,
    parent: r.parent_id,
    replies: r.replies,
    likes: r.likes,
    liked: Boolean(r.liked),
    canDelete: r.author_id === v.id || (r.parent_id !== null && rootAuthor === v.id),
  };
}

/** 쪽 넘기기 기준: 앞 쪽의 마지막 게시물(때와 id). 같은 때에 올린 것이 쪽 경계에서 빠지지 않게 id 로 한 번 더 가른다. */
function before(c: C): [number, string] {
  const n = Number(c.req.query("before"));
  return Number.isFinite(n) && n > 0 ? [n, c.req.query("beforeId") ?? "￿"] : [Number.MAX_SAFE_INTEGER, ""];
}

/** 보는 사람이 볼 수 있는 게시물 하나. 없거나 볼 수 없으면 null. */
async function visibleRoot(db: D1Database, id: string, v: Viewer) {
  return db
    .prepare(`SELECT ${COLS} ${FROM} WHERE p.id = ?3 AND p.parent_id IS NULL AND ${VISIBLE}`)
    .bind(v.couple_id, v.id, id)
    .first<Row>();
}

async function thread(db: D1Database, root: Row, v: Viewer): Promise<PostThread> {
  const rows = await db
    .prepare(`SELECT ${COLS} ${FROM} WHERE p.parent_id = ?3 AND ${VISIBLE} ORDER BY p.at LIMIT 200`)
    .bind(v.couple_id, v.id, root.id)
    .all<Row>();
  return { post: viewOf(root, v), replies: rows.results.map((r) => viewOf(r, v, root.author_id)) };
}

/** 게시물의 댓글 수·좋아요 수를 다시 센다(같은 일을 두 번 해도 같다) */
const recount = {
  replies: (db: D1Database, id: string) => db.prepare("UPDATE posts SET replies = (SELECT COUNT(*) FROM posts WHERE parent_id = ?1) WHERE id = ?1").bind(id),
  likes: (db: D1Database, id: string) => db.prepare("UPDATE posts SET likes = (SELECT COUNT(*) FROM post_likes WHERE post_id = ?1) WHERE id = ?1").bind(id),
};

/** 올린 파일이 정말 그 종류의 사진인가(머리 바이트) */
function photoKind(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

/** 사진의 가로·세로(화면이 잰 값). 이상한 값은 정사각형으로, 너무 길쭉한 비율은 1:2~2:1 안으로. */
function sizeOf(raw: unknown): [number, number] {
  const [w, h] = String(raw ?? "")
    .split(",")
    .map((x) => Math.round(Number(x)));
  if (!(w > 0 && h > 0 && w <= 8192 && h <= 8192)) return [1080, 1080];
  const r = Math.min(2, Math.max(0.5, w / h));
  return [Math.round(h * r), h];
}

/** 내 게시물에 남이 댓글을 달면 올린 사람에게 한 통(웹 푸시, 아니면 jarvis 에서 온 사람은 jarvis 알림). 실패해도 댓글은 남는다. */
async function tellReply(c: C, root: Row, replyId: string, by: { id: string; name: string; named: number }, body: string) {
  if (root.author_id === by.id) return;
  const r = await c.env.DB.prepare(
    `SELECT u.id, c.slug, l.subject, EXISTS (SELECT 1 FROM push_subs s WHERE s.user_id = u.id) AS push
     FROM users u JOIN couples c ON c.id = u.couple_id LEFT JOIN sso_links l ON l.user_id = u.id AND l.provider = 'jarvis'
     WHERE u.id = ?`,
  )
    .bind(root.author_id)
    .first<{ id: string; slug: string; subject: string | null; push: number }>();
  if (!r || !channelOf(r)) return;
  const who = by.named ? by.name : UNNAMED;
  const line = body.length > 60 ? `${body.slice(0, 60)}…` : body;
  try {
    await tellOne(c.env, r, {
      title: `${josa(who, "이", "가")} 내 게시물에 댓글을 달았어요`,
      body: `블라썸 · ${line}`,
      key: `post-reply:${replyId}:${r.subject ?? r.id}`,
      url: `/h/${r.slug}?tab=neighbors&post=${root.id}`,
      tag: `post:${root.id}`,
    });
  } catch (err) {
    console.warn("댓글 알림을 보내지 못했습니다", { err: String(err) });
  }
}

export function mountPosts(app: Hono<AppEnv>, h: Helpers) {
  /** 피드: 게시물만, 새것부터. ?author=사람 id 면 그 사람의 게시물만(그 사람이 보이지 않으면 404). */
  app.get("/posts", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const author = c.req.query("author");
    const t = before(c);
    let who: PostPage["author"];
    if (author) {
      const a = await db
        .prepare(
          `SELECT u.id AS author_id, u.name, u.named, u.look, u.couple_id, c.name AS home, c.slug,
                  (SELECT COUNT(*) FROM users u2 WHERE u2.couple_id = u.couple_id AND u2.created_at < u.created_at) AS idx,
                  (SELECT COUNT(*) FROM posts p2 WHERE p2.author_id = u.id AND p2.parent_id IS NULL) AS count
           FROM users u JOIN couples c ON c.id = u.couple_id WHERE u.id = ?3 AND ${VISIBLE}`,
        )
        .bind(user.couple_id, user.id, author)
        .first<Row & { count: number }>();
      if (!a) fail(404, "no_author", "볼 수 없는 이웃이에요.");
      who = { ...authorOf(a, user), count: a.count };
    }
    const rows = await db
      .prepare(
        `SELECT ${COLS} ${FROM}
         WHERE p.parent_id IS NULL AND (p.at < ?3 OR (p.at = ?3 AND p.id < ?4)) ${author ? "AND p.author_id = ?5" : ""} AND ${VISIBLE}
         ORDER BY p.at DESC, p.id DESC LIMIT ${PAGE + 1}`,
      )
      .bind(...[user.couple_id, user.id, t[0], t[1], ...(author ? [author] : [])])
      .all<Row>();
    const page: PostPage = { posts: rows.results.slice(0, PAGE).map((r) => viewOf(r, user)), more: rows.results.length > PAGE, ...(who ? { author: who } : {}) };
    return c.json(page);
  });

  /** 게시물 하나와 그 댓글. 댓글 id 면 그 게시물을 연다. */
  app.get("/posts/:id", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const row = await db.prepare("SELECT parent_id FROM posts WHERE id = ?").bind(c.req.param("id")).first<{ parent_id: string | null }>();
    const root = row ? await visibleRoot(db, row.parent_id ?? c.req.param("id"), user) : null;
    if (!root) fail(404, "no_post", "지워졌거나 볼 수 없는 게시물이에요.");
    return c.json(await thread(db, root, user));
  });

  /** 게시물 사진: 그 게시물을 볼 수 있는 사람에게만. 사진은 바뀌지 않아 오래 둔다. */
  app.get("/posts/:id/photos/:idx", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    if (!(await visibleRoot(db, c.req.param("id"), user))) fail(404, "no_photo", "사진이 없어요.");
    const row = await db
      .prepare("SELECT mime, data FROM post_photos WHERE post_id = ? AND idx = ?")
      .bind(c.req.param("id"), Number(c.req.param("idx")) || 0)
      .first<{ mime: string; data: ArrayBuffer | number[] }>();
    if (!row) fail(404, "no_photo", "사진이 없어요.");
    const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data);
    return new Response(bytes, { headers: { "Content-Type": row.mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  });

  /**
   * 올리기. 게시물은 여러 부분 양식(body, photo 파일 1~4장, 사진마다 size="가로,세로"), 댓글은 JSON {body, parent}
   * (댓글에 단 댓글도 같은 게시물 아래로 간다).
   */
  app.post("/posts", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const t = h.now();
    const multipart = (c.req.header("Content-Type") ?? "").startsWith("multipart/form-data");
    if (!multipart) {
      const b = await h.body<{ body: string; parent: string }>(c);
      if (!b.parent) fail(400, "no_photo", "사진을 한 장 이상 골라 주세요.");
      const content = text(b.body, "댓글", 1, COMMENT_MAX);
      const p = await db.prepare("SELECT parent_id FROM posts WHERE id = ?").bind(String(b.parent)).first<{ parent_id: string | null }>();
      const root = p ? await visibleRoot(db, p.parent_id ?? String(b.parent), user) : null;
      if (!root) fail(404, "no_post", "댓글을 달 게시물이 지워졌거나 볼 수 없어요.");
      if (!(await h.claim(db, user.id, dayKey(t), "post-reply", DAILY.reply))) fail(429, "too_many", "오늘은 댓글을 충분히 달았어요. 내일 또 달아 주세요.");
      const id = newId();
      await h.write(db, [db.prepare("INSERT INTO posts (id, author_id, parent_id, body, at) VALUES (?, ?, ?, ?, ?)").bind(id, user.id, root.id, content, t), recount.replies(db, root.id)]);
      c.executionCtx.waitUntil(tellReply(c, root, id, user, content));
      const fresh = (await visibleRoot(db, root.id, user))!;
      return c.json(await thread(db, fresh, user));
    }

    const form = await c.req.formData();
    const caption = text(form.get("body") ?? "", "글", 0, CAPTION_MAX);
    const files = form.getAll("photo").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
    const sizes = form.getAll("size");
    if (!files.length) fail(400, "no_photo", "사진을 한 장 이상 골라 주세요.");
    if (files.length > PHOTOS_MAX) fail(400, "too_many_photos", `사진은 ${PHOTOS_MAX}장까지 올릴 수 있어요.`);
    const photos: { mime: string; data: ArrayBuffer; size: [number, number] }[] = [];
    for (const [i, f] of files.entries()) {
      const data = await f.arrayBuffer();
      if (data.byteLength > PHOTO_BYTES) fail(413, "too_big", "사진이 너무 커요. 다시 골라 주세요.");
      const mime = photoKind(new Uint8Array(data.slice(0, 12)));
      if (!mime || data.byteLength < 100) fail(415, "bad_type", "사진(JPEG, WEBP, PNG)만 올릴 수 있어요.");
      photos.push({ mime, data, size: sizeOf(sizes[i]) });
    }
    if (!(await h.claim(db, user.id, dayKey(t), "post", DAILY.post))) fail(429, "too_many", "오늘은 게시물을 충분히 올렸어요. 내일 또 올려 주세요.");
    const id = newId();
    await h.write(db, [
      db.prepare("INSERT INTO posts (id, author_id, parent_id, body, media, at) VALUES (?, ?, NULL, ?, ?, ?)").bind(id, user.id, caption, JSON.stringify(photos.map((p) => p.size)), t),
      ...photos.map((p, i) => db.prepare("INSERT INTO post_photos (post_id, idx, mime, data) VALUES (?, ?, ?, ?)").bind(id, i, p.mime, p.data)),
    ]);
    const row = (await visibleRoot(db, id, user))!;
    return c.json({ post: viewOf(row, user) });
  });

  /** 지우기: 내 것, 또는 내 게시물에 달린 댓글. 게시물을 지우면 사진과 그 아래 댓글도 함께 지운다. */
  app.delete("/posts/:id", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const id = c.req.param("id");
    const p = await db
      .prepare("SELECT p.author_id, p.parent_id, r.author_id AS root_author FROM posts p LEFT JOIN posts r ON r.id = p.parent_id WHERE p.id = ?")
      .bind(id)
      .first<{ author_id: string; parent_id: string | null; root_author: string | null }>();
    if (!p || (p.author_id !== user.id && p.root_author !== user.id)) fail(404, "no_post", "지울 게시물이 없어요.");
    if (p.parent_id) {
      await h.write(db, [db.prepare("DELETE FROM post_likes WHERE post_id = ?").bind(id), db.prepare("DELETE FROM posts WHERE id = ?").bind(id), recount.replies(db, p.parent_id)]);
    } else {
      await h.write(db, [
        db.prepare("DELETE FROM post_likes WHERE post_id = ?1 OR post_id IN (SELECT id FROM posts WHERE parent_id = ?1)").bind(id),
        db.prepare("DELETE FROM post_photos WHERE post_id = ?").bind(id),
        db.prepare("DELETE FROM posts WHERE parent_id = ?").bind(id),
        db.prepare("DELETE FROM posts WHERE id = ?").bind(id),
      ]);
    }
    return c.json({ ok: true });
  });

  /** 좋아요 켜기(PUT)·끄기(DELETE). 몇 번을 눌러도 한 사람은 하나다. */
  for (const method of ["put", "delete"] as const) {
    app[method]("/posts/:id/like", async (c) => {
      const user = h.requireUser(c);
      const db = c.env.DB;
      const id = c.req.param("id");
      const p = await db.prepare("SELECT parent_id FROM posts WHERE id = ?").bind(id).first<{ parent_id: string | null }>();
      if (!p || !(await visibleRoot(db, p.parent_id ?? id, user))) fail(404, "no_post", "지워졌거나 볼 수 없는 게시물이에요.");
      const set =
        method === "put"
          ? db.prepare("INSERT OR IGNORE INTO post_likes (post_id, user_id, at) VALUES (?, ?, ?)").bind(id, user.id, h.now())
          : db.prepare("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?").bind(id, user.id);
      await h.write(db, [set, recount.likes(db, id)]);
      const r = await db.prepare("SELECT likes FROM posts WHERE id = ?").bind(id).first<{ likes: number }>();
      return c.json({ likes: r?.likes ?? 0, liked: method === "put" });
    });
  }
}
