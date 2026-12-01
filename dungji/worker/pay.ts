// 별 충전: 무엇을 얼마에 사는지 주문(ready)으로 남기고, 결제가 끝나면 paid 로 바꾸며 별을 한 번만 넣는다.
// 어느 결제창으로 받는지는 worker/paymode.ts 가 정한다.
//
// - 블라썸 안의 시험 결제창(mock): src/pages/pay.tsx 의 결제하기가 POST /stars/charge/:id/pay 로 끝낸다(돈 없음).
// - 토스페이먼츠 결제창(toss): 화면이 토스 SDK 로 결제창을 열고, 토스가 successUrl(GET /pay/toss/success)로 돌려보내면
//   서버가 주소의 금액을 주문과 대조한 뒤 결제 승인 API 를 부르고, 승인된 결제(DONE)의 주문 번호·금액이 맞으면 별을 넣는다.
//   결제위젯 키(gck)면 결제 페이지(/pay/:id)가 결제 수단·약관을 그리고 같은 길로 돌아온다.
//   실패·창 닫기는 failUrl(GET /pay/toss/fail). 둘 다 로그인을 묻지 않는다: jarvis 안(프레임)에서는 결제창을 새 창으로
//   여는데, 그 창(아이폰 홈 화면 앱이면 사파리)에는 블라썸 로그인이 없을 수 있어서다. 주문 번호(16자 무작위)가 열쇠이고,
//   돈이 오가는지는 토스가 시크릿 키로 확인해 준다. 돌아오는 길이 끊겼으면 POST /pay/:id/check 가 토스에 물어 마저 끝낸다.

import type { Context, Hono } from "hono";
import type { ChargeDone, ChargeView, PayView } from "../shared/api";
import { starPack } from "../shared/goods";
import type { AppEnv, Helpers } from "./index";
import { chargeReason, MOCK_PROVIDER, orderName, payMode, TOSS_PROVIDER, tossKeys, tossOrigin, tossPaid, type TossKeys } from "./paymode";
import { fail, newId } from "./util";

type C = Context<AppEnv>;

interface ChargeRow {
  id: string;
  user_id: string;
  pack: string;
  won: number;
  stars: number;
  status: "ready" | "paid" | "failed" | "refunded";
  provider: string | null;
  ref: string | null;
  at: number;
  paid_at: number | null;
  /** 주문한 사람의 둥지 */
  couple_id: string;
}

const CHARGE = "SELECT c.*, u.couple_id FROM charges c JOIN users u ON u.id = c.user_id WHERE c.id = ?";

async function chargeOf(db: D1Database, id: string) {
  return db.prepare(CHARGE).bind(id).first<ChargeRow>();
}

async function ownCharge(db: D1Database, id: string, userId: string) {
  const row = await chargeOf(db, id);
  if (!row || row.user_id !== userId) fail(404, "no_charge", "그런 주문은 없어요.");
  return row;
}

async function doneView(db: D1Database, userId: string, row: ChargeRow, already: boolean): Promise<ChargeDone> {
  const me = await db.prepare("SELECT stars FROM users WHERE id = ?").bind(userId).first<{ stars: number }>();
  return { added: row.stars, stars: me?.stars ?? 0, already };
}

/**
 * 주문을 paid 로 바꾸며 별을 넣는다(한 묶음). 이번 시도만의 표시(nonce)를 ref 에 먼저 적고, 별 넣기는 그 표시로 paid 가 된
 * 주문이 있을 때만 일어난다. 그래서 두 번·동시에 불러도 별은 한 번만이다. 끝에 ref 를 거래 번호(토스의 paymentKey)로 바꾼다.
 * 이번에 paid 로 바꿨으면 true.
 */
async function credit(h: Helpers, db: D1Database, row: ChargeRow, ref: string, reason: string) {
  const t = h.now();
  const nonce = `n_${newId()}`;
  const mine = "SELECT 1 FROM charges WHERE id = ? AND ref = ?";
  const [upd] = await h.write(db, [
    db.prepare("UPDATE charges SET status = 'paid', paid_at = ?, ref = ? WHERE id = ? AND status = 'ready'").bind(t, nonce, row.id),
    db.prepare(`UPDATE users SET stars = stars + ? WHERE id = ? AND EXISTS (${mine})`).bind(row.stars, row.user_id, row.id, nonce),
    db.prepare(`INSERT INTO star_ledger (user_id, delta, reason, at) SELECT ?, ?, ?, ? WHERE EXISTS (${mine})`).bind(row.user_id, row.stars, reason, t, row.id, nonce),
    db.prepare("UPDATE charges SET ref = ? WHERE id = ? AND ref = ?").bind(ref, row.id, nonce),
  ]);
  return Boolean(upd?.meta.changes);
}

async function failCharge(db: D1Database, id: string) {
  await db.prepare("UPDATE charges SET status = 'failed' WHERE id = ? AND status = 'ready'").bind(id).run();
}

type TossAnswer = { ok: true; body: Record<string, unknown> } | { ok: false; status: number; code: string; message: string };

/** 토스페이먼츠 API 한 번(시크릿 키로 Basic 인증). 닿지 못하면 status 0. */
async function toss(c: C, keys: TossKeys, path: string, body?: unknown): Promise<TossAnswer> {
  try {
    const res = await fetch(`${tossOrigin(c.env)}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Basic ${btoa(`${keys.secret}:`)}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && json) return { ok: true, body: json };
    return { ok: false, status: res.status, code: String(json?.code ?? `HTTP_${res.status}`), message: String(json?.message ?? "토스페이먼츠가 답하지 않았어요.") };
  } catch (err) {
    console.warn("토스페이먼츠에 닿지 못했습니다", { path, err: String(err) });
    return { ok: false, status: 0, code: "TOSS_UNREACHABLE", message: "토스페이먼츠에 닿지 못했어요." };
  }
}

/**
 * 토스 결제를 확정한다: 승인 API → 이미 승인된 결제면 조회해서 같은 판단 → DONE 이고 주문 번호·금액이 맞으면 별.
 * keep 이면 주문을 ready 로 둔다(토스가 잠시 답하지 못했다 - 나중에 /pay/:id/check 가 마저 끝낸다).
 */
async function settleToss(c: C, h: Helpers, row: ChargeRow, paymentKey: string): Promise<{ done: true } | { done: false; code: string; message: string; keep: boolean }> {
  const keys = tossKeys(c.env);
  const mode = payMode(c.env, row.couple_id);
  if (!keys || mode?.via !== "toss") return { done: false, code: "pay_off", message: "지금은 이 결제를 받을 수 없어요.", keep: true };
  let r = await toss(c, keys, "/v1/payments/confirm", { paymentKey, orderId: row.id, amount: row.won });
  if (!r.ok && r.code === "ALREADY_PROCESSED_PAYMENT") r = await toss(c, keys, `/v1/payments/${encodeURIComponent(paymentKey)}`);
  if (!r.ok) return { done: false, code: r.code, message: r.message, keep: r.status === 0 || r.status >= 500 };
  if (!tossPaid(r.body, row)) return { done: false, code: "bad_payment", message: "결제 내용이 주문과 달라요.", keep: false };
  await credit(h, c.env.DB, row, paymentKey, chargeReason(mode));
  return { done: true };
}

/** 결제 페이지(/pay/:id)로 돌려보내는 주소: 까닭(code·message)과 새 창 표시(w) */
function payPath(id: string, q: { code?: string; message?: string; w?: boolean } = {}) {
  const s = new URLSearchParams();
  if (q.code) s.set("code", q.code.slice(0, 64));
  if (q.message) s.set("message", q.message.slice(0, 200));
  if (q.w) s.set("w", "1");
  const qs = s.toString();
  return `/pay/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`;
}

export function mountPay(app: Hono<AppEnv>, h: Helpers) {
  async function payView(c: C, row: ChargeRow): Promise<PayView> {
    const keys = tossKeys(c.env);
    const mode = payMode(c.env, row.couple_id);
    const toss = row.provider === TOSS_PROVIDER;
    const me = c.get("user");
    const home = me?.id === row.user_id ? await c.env.DB.prepare("SELECT slug FROM couples WHERE id = ?").bind(row.couple_id).first<{ slug: string }>() : null;
    return {
      id: row.id,
      stars: row.stars,
      won: row.won,
      orderName: orderName(row.stars),
      status: row.status,
      via: toss ? "toss" : "mock",
      test: !toss || !keys?.live,
      clientKey: toss && row.status === "ready" && mode?.via === "toss" && keys ? keys.client : null,
      kind: toss && row.status === "ready" && mode?.via === "toss" && keys ? keys.kind : null,
      back: home ? `/h/${encodeURIComponent(home.slug)}?tab=stars` : null,
    };
  }

  /** 주문: 결제창을 열기 전에 무엇을 얼마에 사는지 남긴다. 결제가 끝나면 이 값과 대조한다. */
  app.post("/stars/charge", async (c) => {
    const user = h.requireUser(c);
    const b = await h.body<{ pack: string }>(c);
    const pack = starPack(String(b.pack ?? ""));
    if (!pack) fail(404, "no_pack", "그런 꾸러미는 없어요.");
    const mode = payMode(c.env, user.couple_id);
    if (!mode) fail(503, "no_payments", "별 충전은 아직 준비 중이에요.");
    const id = newId();
    const provider = mode.via === "toss" ? TOSS_PROVIDER : MOCK_PROVIDER;
    await c.env.DB.prepare("INSERT INTO charges (id, user_id, pack, won, stars, status, provider, at) VALUES (?, ?, ?, ?, ?, 'ready', ?, ?)")
      .bind(id, user.id, pack.key, pack.won, pack.stars, provider, h.now())
      .run();
    const charge: ChargeView = {
      id,
      pack: pack.key,
      won: pack.won,
      stars: pack.stars,
      via: mode.via,
      test: mode.test,
      orderName: orderName(pack.stars),
      clientKey: mode.via === "toss" ? tossKeys(c.env)!.client : null,
      kind: mode.via === "toss" ? tossKeys(c.env)!.kind : null,
    };
    return c.json({ charge });
  });

  /**
   * 블라썸 안의 시험 결제창의 '결제하기': 결제된 것으로 보고 주문을 paid 로 바꾸며 별을 넣는다(두 번 눌러도 한 번).
   * 시험 둥지에서만, 시험 결제창으로 만든 주문만.
   */
  app.post("/stars/charge/:id/pay", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const row = await ownCharge(db, c.req.param("id"), user.id);
    if (row.provider !== MOCK_PROVIDER) fail(409, "not_test", "시험 결제로 만든 주문이 아니에요.");
    if (!payMode(c.env, user.couple_id)?.test) fail(409, "test_off", "이 블라썸은 시험 결제가 꺼져 있어요.");
    if (row.status === "paid") return c.json(await doneView(db, user.id, row, true));
    if (row.status !== "ready") fail(409, "charge_closed", "이미 끝난 주문이에요. 다시 충전해 주세요.");
    // 진짜 결제창은 승인 결과의 금액을 주문과 대조한다. 시험 결제도 꾸러미의 값이 주문과 같은지 본다.
    const pack = starPack(row.pack);
    if (!pack || pack.won !== row.won || pack.stars !== row.stars) fail(409, "bad_amount", "주문 금액이 맞지 않아요. 다시 충전해 주세요.");
    const fresh = await credit(h, db, row, `${MOCK_PROVIDER}_${newId()}`, chargeReason({ via: "mock", test: true }));
    if (!fresh) {
      // 같은 주문을 동시에 두 번 눌렀다: 먼저 끝난 쪽이 별을 넣었다
      const again = await ownCharge(db, row.id, user.id);
      if (again.status !== "paid") fail(409, "charge_closed", "이미 끝난 주문이에요. 다시 충전해 주세요.");
      return c.json(await doneView(db, user.id, again, true));
    }
    return c.json(await doneView(db, user.id, row, false));
  });

  /** 결제창에서 그만뒀거나 결제가 실패했다: 주문을 failed 로(별은 그대로). 이미 끝난 주문은 그대로 둔다. */
  app.post("/stars/charge/:id/cancel", async (c) => {
    const user = h.requireUser(c);
    const row = await ownCharge(c.env.DB, c.req.param("id"), user.id);
    if (row.status === "ready") await failCharge(c.env.DB, row.id);
    return c.json({ ok: true });
  });

  /** 토스 결제창이 결제를 마치고 돌려보내는 곳: 금액을 주문과 대조하고 승인한 뒤 결제 페이지로 */
  app.get("/pay/toss/success", async (c) => {
    const id = String(c.req.query("orderId") ?? "");
    const paymentKey = String(c.req.query("paymentKey") ?? "");
    const amount = Number(c.req.query("amount"));
    const w = c.req.query("w") === "1";
    const db = c.env.DB;
    const row = id ? await chargeOf(db, id) : null;
    if (!row || row.provider !== TOSS_PROVIDER) return c.redirect(payPath(id, { code: "no_charge", w }), 302);
    if (row.status === "paid") return c.redirect(payPath(id, { w }), 302);
    if (row.status !== "ready") return c.redirect(payPath(id, { code: "charge_closed", w }), 302);
    if (!paymentKey || amount !== row.won) {
      await failCharge(db, row.id);
      return c.redirect(payPath(id, { code: "bad_amount", w }), 302);
    }
    const r = await settleToss(c, h, row, paymentKey);
    if (r.done) return c.redirect(payPath(id, { w }), 302);
    if (!r.keep) await failCharge(db, row.id);
    // 토스가 잠시 답하지 못했다: 거래 번호를 주문에 적어 두면 /pay/:id/check 가 그것으로 마저 끝낸다
    else await db.prepare("UPDATE charges SET ref = ? WHERE id = ? AND status = 'ready'").bind(paymentKey, row.id).run();
    return c.redirect(payPath(id, { code: r.code, message: r.message, w }), 302);
  });

  /** 토스 결제창에서 그만뒀거나(PAY_PROCESS_CANCELED) 실패했다: 주문을 failed 로 하고 결제 페이지로 */
  app.get("/pay/toss/fail", async (c) => {
    const id = String(c.req.query("charge") ?? c.req.query("orderId") ?? "");
    const w = c.req.query("w") === "1";
    if (id) await c.env.DB.prepare("UPDATE charges SET status = 'failed' WHERE id = ? AND status = 'ready' AND provider = ?").bind(id, TOSS_PROVIDER).run();
    return c.redirect(payPath(id, { code: String(c.req.query("code") ?? "PAY_PROCESS_ABORTED"), message: String(c.req.query("message") ?? ""), w }), 302);
  });

  /** 결제 페이지가 읽는 주문(로그인 없이, 주문 번호가 열쇠). 주문한 사람이 보고 있으면 돌아갈 곳도 */
  app.get("/pay/:id", async (c) => {
    const row = await chargeOf(c.env.DB, c.req.param("id"));
    if (!row) fail(404, "no_charge", "그런 주문은 없어요.");
    return c.json({ pay: await payView(c, row) });
  });

  /**
   * 토스로 결제했는데 돌아오는 길이 끊겼을 때(창을 닫았다, 연결이 끊겼다, 토스가 잠시 답하지 못했다): 토스에 이 주문의 결제를
   * 물어, 승인됐으면(DONE) 별을 넣고 인증만 된 채(IN_PROGRESS) 남았으면 마저 승인한다. 거래 번호를 적어 둔 주문은 그것으로,
   * 아니면 주문 번호로 묻는다(주문 번호로 묻기는 결제창 키만 된다). 결제 페이지와 jarvis 안의 별 칸이 부른다.
   */
  app.post("/pay/:id/check", async (c) => {
    const db = c.env.DB;
    let row = await chargeOf(db, c.req.param("id"));
    if (!row) fail(404, "no_charge", "그런 주문은 없어요.");
    const keys = tossKeys(c.env);
    const mode = payMode(c.env, row.couple_id);
    if (row.provider === TOSS_PROVIDER && row.status === "ready" && keys && mode?.via === "toss") {
      const r = row.ref
        ? await toss(c, keys, `/v1/payments/${encodeURIComponent(row.ref)}`)
        : keys.kind === "window"
          ? await toss(c, keys, `/v1/payments/orders/${encodeURIComponent(row.id)}`)
          : null;
      if (r?.ok && typeof r.body.paymentKey === "string") {
        if (tossPaid(r.body, row)) await credit(h, db, row, r.body.paymentKey, chargeReason(mode));
        else if (r.body.status === "IN_PROGRESS") {
          const s = await settleToss(c, h, row, r.body.paymentKey);
          if (!s.done && !s.keep) await failCharge(db, row.id);
        }
        row = (await chargeOf(db, row.id))!;
      }
    }
    return c.json({ pay: await payView(c, row) });
  });
}
