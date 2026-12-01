// 별 충전 꾸러미와 시험 결제창. 충전을 누르면 서버에 주문(무엇·얼마)을 남기고 결제창을 연다. 결제 대행사는 아직 없어서,
// 시험 결제를 켠 블라썸(worker/pay.ts 의 PAY_TEST_COUPLES)에서만 대행사 결제창 대신 블라썸 안의 시험 결제창이 뜬다:
// 결제하기(승인된 것으로 보고 별을 넣는다)·실패해 보기·그만두기. 돈은 나가지 않는다.

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ChargeDone, ChargeView, StarsView } from "../../shared/api";
import type { StarPack } from "../../shared/goods";
import { ApiError, post } from "../lib/api";
import { starsChanged } from "../lib/stars";
import { useToast } from "../lib/toast";
import { Stars } from "../ui/icons";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 충전 꾸러미 셋과 (시험 결제를 켠 블라썸이면) 그 안내. 결제를 마치면 별을 그리는 곳들이 다시 읽는다(starsChanged). */
export function ChargePacks({ view }: { view: StarsView }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<ChargeView | null>(null);

  const start = async (p: StarPack) => {
    if (busy) return;
    setBusy(p.key);
    try {
      const r = await post<{ charge: ChargeView }>("/stars/charge", { pack: p.key });
      if (r.charge.test) setOpen(r.charge);
      else {
        // 결제 대행사의 결제창은 아직 붙지 않았다: 만든 주문은 거둔다
        void post(`/stars/charge/${r.charge.id}/cancel`).catch(() => undefined);
        toast.show("결제창은 아직 준비 중이에요.");
      }
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "충전하지 못했어요.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {view.test && (
        <p role="note" className="mt-3 rounded-xl border border-edge px-3.5 py-2.5 text-aside text-dim">
          시험 결제를 켠 블라썸이에요. 충전하면 시험 결제창이 뜨고, 돈은 나가지 않아요.
        </p>
      )}
      <ul className="mt-4 grid grid-cols-3 gap-2">
        {view.packs.map((p) => (
          <li key={p.key} className="flex flex-col items-center rounded-xl bg-glass p-3 text-center">
            <Stars n={p.stars} className="text-title font-semibold" />
            <span className="tnum mt-1 text-aside text-dim">{won(p.won)}</span>
            <button
              type="button"
              disabled={!view.payments || busy !== null}
              aria-label={`별 ${p.stars}개 ${won(p.won)}에 충전`}
              className="btn btn-approve mt-2 h-11 min-h-0 w-full text-ui"
              onClick={() => void start(p)}
            >
              충전
            </button>
          </li>
        ))}
      </ul>
      {!view.payments && <p className="mt-2 text-aside text-dim">별 충전은 결제를 붙이는 대로 열려요.</p>}
      {open && <TestCheckout charge={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/**
 * 시험 결제창: 확인 창처럼 어디서나 화면 가운데에 뜬다(탭 바의 별 칸 위). 바깥·Esc·그만두기는 주문을 거두고 이 창만 닫는다.
 * 결제하기는 서버가 주문을 paid 로 바꾸며 별을 한 번만 넣는다(두 번 눌러도 한 번).
 */
function TestCheckout({ charge, onClose }: { charge: ChargeView; onClose: () => void }) {
  const toast = useToast();
  const titleId = useId();
  const [busy, setBusy] = useState<"pay" | "fail" | null>(null);

  const cancel = () => {
    if (busy) return;
    void post(`/stars/charge/${charge.id}/cancel`).catch(() => undefined);
    onClose();
  };
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;

  // Esc 는 이 창만 닫는다: 아래에 열린 시트(document 의 keydown)까지 가지 않게 window 의 잡는 단계에서 멈춘다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      cancelRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const pay = async () => {
    if (busy) return;
    setBusy("pay");
    try {
      const done = await post<ChargeDone>(`/stars/charge/${charge.id}/pay`);
      starsChanged();
      toast.show(done.already ? "이미 결제를 마친 주문이에요. 별은 한 번만 들어와요." : `별 ${done.added}개를 받았어요.`);
      onClose();
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "결제를 마치지 못했어요. 별은 그대로예요.");
      setBusy(null);
    }
  };

  const fail = async () => {
    if (busy) return;
    setBusy("fail");
    try {
      await post(`/stars/charge/${charge.id}/cancel`);
    } catch {
      // 주문은 결제되지 않은 채 남고, 다시 결제할 길이 없다
    }
    toast.show("결제하지 못했어요. 별은 그대로예요.");
    onClose();
  };

  return createPortal(
    <div className="sheet-backdrop is-center" style={{ zIndex: 70 }} onClick={cancel}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet is-small px-5 pt-5 pb-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-title font-semibold">
            시험 결제
          </h2>
          <span className="shrink-0 rounded-full border border-edge px-2.5 py-1 text-meta text-dim">돈이 나가지 않아요</span>
        </div>
        <dl className="mt-4 space-y-2 rounded-xl bg-glass px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-body">충전할 별</dt>
            <dd>
              <Stars n={charge.stars} className="text-heading font-semibold" />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 text-ui">
            <dt className="text-dim">결제 금액</dt>
            <dd className="tnum font-semibold">{won(charge.won)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 text-aside text-dim">
            <dt>주문 번호</dt>
            <dd className="tnum">{charge.id.slice(0, 8)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-aside text-dim">진짜 결제창 대신 뜨는 시험 화면이에요. 결제하기를 누르면 결제된 것으로 보고 별을 넣어요.</p>
        <button type="button" className="btn btn-approve mt-4 h-12 w-full text-ui" disabled={busy !== null} onClick={() => void pay()} autoFocus>
          {busy === "pay" ? "결제하는 중" : `${won(charge.won)} 결제하기`}
        </button>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-raised h-11 text-ui" disabled={busy !== null} onClick={() => void fail()}>
            실패해 보기
          </button>
          <button type="button" className="btn btn-soft h-11 text-ui" disabled={busy !== null} onClick={cancel}>
            그만두기
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
