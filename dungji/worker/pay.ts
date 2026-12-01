// 별 충전: 무엇을 얼마에 사는지 주문(ready)으로 남기고, 결제가 끝나면 paid 로 바꾸며 별을 한 번만 넣는다.
// 결제 대행사는 아직 붙지 않았다. 시험 결제를 켠 둥지(PAY_TEST_COUPLES)에서는 블라썸 안의 시험 결제창
// (src/pages/pay.tsx)이 결제하기·실패해 보기·그만두기를 고르게 하고, 결제하기는 돈 없이 별을 넣는다.
// 진짜 대행사도 같은 길이다: 주문 → 대행사 결제창 → 서버가 승인을 확인하고 금액을 주문과 대조 → paid·별.

import type { Hono } from "hono";
import type { ChargeDone, ChargeView } from "../shared/api";
import { starPack } from "../shared/goods";
import type { AppEnv, Helpers } from "./index";
import { payMode, TEST_PROVIDER } from "./paymode";
import { fail, newId } from "./util";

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
}

async function ownCharge(db: D1Database, id: string, userId: string) {
  const row = await db.prepare("SELECT * FROM charges WHERE id = ? AND user_id = ?").bind(id, userId).first<ChargeRow>();
  if (!row) fail(404, "no_charge", "그런 주문은 없어요.");
  return row;
}

async function doneView(db: D1Database, userId: string, row: ChargeRow, already: boolean): Promise<ChargeDone> {
  const me = await db.prepare("SELECT stars FROM users WHERE id = ?").bind(userId).first<{ stars: number }>();
  return { added: row.stars, stars: me?.stars ?? 0, already };
}

export function mountPay(app: Hono<AppEnv>, h: Helpers) {
  /** 주문: 결제창을 열기 전에 무엇을 얼마에 사는지 남긴다. 결제가 끝나면 이 값과 대조한다. */
  app.post("/stars/charge", async (c) => {
    const user = h.requireUser(c);
    const b = await h.body<{ pack: string }>(c);
    const pack = starPack(String(b.pack ?? ""));
    if (!pack) fail(404, "no_pack", "그런 꾸러미는 없어요.");
    const mode = payMode(c.env, user.couple_id);
    if (!mode) fail(503, "no_payments", "별 충전은 아직 준비 중이에요.");
    const id = newId();
    const provider = mode === "test" ? TEST_PROVIDER : c.env.PAY_PROVIDER!;
    await c.env.DB.prepare("INSERT INTO charges (id, user_id, pack, won, stars, status, provider, at) VALUES (?, ?, ?, ?, ?, 'ready', ?, ?)")
      .bind(id, user.id, pack.key, pack.won, pack.stars, provider, h.now())
      .run();
    const charge: ChargeView = { id, pack: pack.key, won: pack.won, stars: pack.stars, provider, test: mode === "test" };
    return c.json({ charge });
  });

  /**
   * 시험 결제창의 '결제하기': 승인된 것으로 보고 주문을 paid 로 바꾸며 별을 넣는다. 세 줄을 한 묶음으로 쓰고,
   * 별 넣기는 이번에 붙인 ref 로 paid 가 된 주문이 있을 때만 일어나서 두 번 눌러도(동시에 눌러도) 별은 한 번만 들어온다.
   */
  app.post("/stars/charge/:id/pay", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const row = await ownCharge(db, c.req.param("id"), user.id);
    if (row.provider !== TEST_PROVIDER) fail(409, "not_test", "시험 결제로 만든 주문이 아니에요.");
    if (payMode(c.env, user.couple_id) !== "test") fail(409, "test_off", "이 블라썸은 시험 결제가 꺼져 있어요.");
    if (row.status === "paid") return c.json(await doneView(db, user.id, row, true));
    if (row.status !== "ready") fail(409, "charge_closed", "이미 끝난 주문이에요. 다시 충전해 주세요.");
    // 진짜 대행사는 여기서 승인 결과의 금액을 주문과 대조한다. 시험 결제도 꾸러미의 값이 주문과 같은지 본다.
    const pack = starPack(row.pack);
    if (!pack || pack.won !== row.won || pack.stars !== row.stars) fail(409, "bad_amount", "주문 금액이 맞지 않아요. 다시 충전해 주세요.");
    const t = h.now();
    const ref = `${TEST_PROVIDER}_${newId()}`;
    const paidNow = "SELECT 1 FROM charges WHERE id = ? AND ref = ?";
    const [upd] = await h.write(db, [
      db.prepare("UPDATE charges SET status = 'paid', paid_at = ?, ref = ? WHERE id = ? AND status = 'ready'").bind(t, ref, row.id),
      db.prepare(`UPDATE users SET stars = stars + ? WHERE id = ? AND EXISTS (${paidNow})`).bind(row.stars, user.id, row.id, ref),
      db.prepare(`INSERT INTO star_ledger (user_id, delta, reason, at) SELECT ?, ?, ?, ? WHERE EXISTS (${paidNow})`).bind(user.id, row.stars, "시험 충전", t, row.id, ref),
    ]);
    if (!upd?.meta.changes) {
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
    if (row.status === "ready") await c.env.DB.prepare("UPDATE charges SET status = 'failed' WHERE id = ? AND status = 'ready'").bind(row.id).run();
    return c.json({ ok: true });
  });
}
