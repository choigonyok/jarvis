// 별 충전 꾸러미와 결제창. 충전을 누르면 서버에 주문(무엇·얼마)을 남기고 결제창을 연다. 어느 결제창인지는 서버가 정한다
// (worker/paymode.ts): 토스페이먼츠(테스트 키면 돈이 나가지 않는 가상 승인), 아니면 시험 둥지의 블라썸 안 시험 결제창.
//
// - 토스 결제창 키(ck): 이 화면에서 바로 토스 결제창을 연다(폰은 페이지째로 가고, 넓은 화면은 위에 뜬다).
//   결제위젯 키(gck): 결제 페이지(/pay/:id)로 가서 결제 수단·약관을 그리고 결제한다. jarvis 안(프레임)은 모바일에서
//   프레임 위 결제창을 쓸 수 없어서 결제 페이지(/pay/:id, src/pages/checkout.tsx)를 새 창으로 열고, 돌아오면 서버에 다시 물어
//   (POST /pay/:id/check) 별이 들어왔는지 알린다.
// - 블라썸 안의 시험 결제창: 결제하기(결제된 것으로 보고 별을 넣는다)·실패해 보기·그만두기.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ChargeDone, ChargeView, PayView, StarsView } from "../../shared/api";
import type { StarPack } from "../../shared/goods";
import { ApiError, post } from "../lib/api";
import { EMBEDDED } from "../lib/embed";
import { go } from "../lib/router";
import { starsChanged } from "../lib/stars";
import { useToast } from "../lib/toast";
import { requestCardPayment, tossError } from "../lib/toss";
import { Stars } from "../ui/icons";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 충전 꾸러미 셋과 (시험 둥지면) 그 안내. 결제를 마치면 별을 그리는 곳들이 다시 읽는다(starsChanged). */
export function ChargePacks({ view }: { view: StarsView }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<ChargeView | null>(null);
  /** 새 창(jarvis 밖)에서 결제 중인 주문: 이 화면으로 돌아오면 서버에 다시 묻는다 */
  const [watch, setWatch] = useState<string | null>(null);

  const start = async (p: StarPack) => {
    if (busy) return;
    setBusy(p.key);
    try {
      const r = await post<{ charge: ChargeView }>("/stars/charge", { pack: p.key });
      // 결제위젯은 결제 페이지에 결제 수단을 그린다: jarvis 밖이면 그 페이지로 바로 간다(jarvis 안은 확인 창이 새 창으로 연다)
      if (r.charge.kind === "widget" && !EMBEDDED) return go(`/pay/${encodeURIComponent(r.charge.id)}`);
      setOpen(r.charge);
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "충전하지 못했어요.");
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    if (!watch) return;
    let asking = false;
    const look = async () => {
      if (asking || document.visibilityState !== "visible") return;
      asking = true;
      try {
        const r = await post<{ pay: PayView }>(`/pay/${encodeURIComponent(watch)}/check`);
        if (r.pay.status === "paid") {
          setWatch(null);
          setOpen(null);
          starsChanged();
          toast.show(`별 ${r.pay.stars}개를 받았어요.`);
        } else if (r.pay.status !== "ready") {
          setWatch(null);
          setOpen(null);
          toast.show("결제하지 못했어요. 별은 그대로예요.");
        }
      } catch {
        // 다음에 돌아올 때 다시 묻는다
      } finally {
        asking = false;
      }
    };
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [watch, toast]);

  return (
    <>
      {view.test && (
        <p role="note" className="mt-3 rounded-xl border border-edge px-3.5 py-2.5 text-aside text-dim">
          {view.via === "toss"
            ? "테스트 결제를 켠 블라썸이에요. 토스페이먼츠 결제창이 뜨고, 결제 정보를 넣어도 돈은 나가지 않아요."
            : "시험 결제를 켠 블라썸이에요. 충전하면 시험 결제창이 뜨고, 돈은 나가지 않아요."}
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
      {open &&
        (open.via === "toss" ? (
          <TossCheckout
            charge={open}
            away={watch === open.id}
            onAway={() => setWatch(open.id)}
            onClose={(cancel) => {
              if (cancel) void post(`/stars/charge/${open.id}/cancel`).catch(() => undefined);
              setOpen(null);
            }}
          />
        ) : (
          <TestCheckout charge={open} onClose={() => setOpen(null)} />
        ))}
    </>
  );
}

/** 가운데 뜨는 결제창의 틀(확인 창과 같은 자리): 바깥·Esc 는 onDismiss. Esc 는 이 창만 닫는다. */
function PayDialog({ title, badge, onDismiss, children }: { title: string; badge: string | null; onDismiss: () => void; children: ReactNode }) {
  const titleId = useId();
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  // Esc 는 이 창만 닫는다: 아래에 열린 시트(document 의 keydown)까지 가지 않게 window 의 잡는 단계에서 멈춘다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      dismissRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  return createPortal(
    <div className="sheet-backdrop is-center" style={{ zIndex: 70 }} onClick={() => dismissRef.current()}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className="sheet is-small px-5 pt-5 pb-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-title font-semibold">
            {title}
          </h2>
          {badge && <span className="shrink-0 rounded-full border border-edge px-2.5 py-1 text-meta text-dim">{badge}</span>}
        </div>
        {children}
      </section>
    </div>,
    document.body,
  );
}

/** 무엇·얼마·주문 번호(결제를 마쳤으면 '받은 별') */
export function ChargeSummary({ stars, won: price, id, done = false }: { stars: number; won: number; id: string; done?: boolean }) {
  return (
    <dl className="mt-4 space-y-2 rounded-xl bg-glass px-4 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <dt className="text-body">{done ? "받은 별" : "충전할 별"}</dt>
        <dd>
          <Stars n={stars} className="text-heading font-semibold" />
        </dd>
      </div>
      <div className="flex items-center justify-between gap-3 text-ui">
        <dt className="text-dim">결제 금액</dt>
        <dd className="tnum font-semibold">{won(price)}</dd>
      </div>
      <div className="flex items-center justify-between gap-3 text-aside text-dim">
        <dt>주문 번호</dt>
        <dd className="tnum">{id.slice(0, 8)}</dd>
      </div>
    </dl>
  );
}

/**
 * 토스페이먼츠 결제창 앞의 확인: jarvis 밖에서는 이 자리에서 토스 결제창을 열고, jarvis 안에서는 결제 페이지를 새 창으로 연다
 * (그 창에서 결제를 마치고 돌아오면 ChargePacks 가 서버에 다시 묻는다). 새 창을 연 뒤에는 닫아도 주문을 거두지 않는다.
 */
function TossCheckout({ charge, away, onAway, onClose }: { charge: ChargeView; away: boolean; onAway: () => void; onClose: (cancel: boolean) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pay = async () => {
    if (busy || !charge.clientKey) return;
    setBusy(true);
    setError(null);
    try {
      await requestCardPayment({ clientKey: charge.clientKey, id: charge.id, won: charge.won, orderName: charge.orderName });
      // 결제창이 이 페이지를 떠나 돌아오는 길로 간다. 넓은 화면에서 창만 닫히면 여기에 남는다.
    } catch (err) {
      setError(tossError(err));
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const r = await post<{ pay: PayView }>(`/pay/${encodeURIComponent(charge.id)}/check`);
      if (r.pay.status === "paid") {
        starsChanged();
        toast.show(`별 ${r.pay.stars}개를 받았어요.`);
        onClose(false);
      } else if (r.pay.status !== "ready") {
        toast.show("결제하지 못했어요. 별은 그대로예요.");
        onClose(false);
      } else setError("아직 결제가 끝나지 않았어요. 새 창에서 결제를 마쳐 주세요.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "결제를 확인하지 못했어요.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <PayDialog title="별 충전" badge={charge.test ? "테스트 · 돈이 나가지 않아요" : null} onDismiss={() => !busy && onClose(!away)}>
      <ChargeSummary stars={charge.stars} won={charge.won} id={charge.id} />
      <p className="mt-3 text-aside text-dim">
        {away
          ? "새 창에서 결제를 마치고 이 화면으로 돌아오면 별이 들어와요."
          : EMBEDDED
            ? "결제는 새 창의 토스페이먼츠 결제창에서 해요. 결제 정보는 블라썸에 남지 않아요."
            : "결제는 토스페이먼츠 결제창에서 해요. 결제 정보는 블라썸에 남지 않아요."}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-aside text-reject">
          {error}
        </p>
      )}
      {away ? (
        <button type="button" className="btn btn-approve mt-4 h-12 w-full text-ui" disabled={checking} onClick={() => void check()} autoFocus>
          {checking ? "확인하는 중" : "결제 확인하기"}
        </button>
      ) : EMBEDDED ? (
        <a className="btn btn-approve mt-4 h-12 w-full text-ui" href={`/pay/${encodeURIComponent(charge.id)}?w=1`} target="_blank" rel="noopener" onClick={onAway} autoFocus>
          결제 창 열기
        </a>
      ) : (
        <button type="button" className="btn btn-approve mt-4 h-12 w-full text-ui" disabled={busy || !charge.clientKey} onClick={() => void pay()} autoFocus>
          {busy ? "결제창을 여는 중" : `${won(charge.won)} 결제하기`}
        </button>
      )}
      <button type="button" className="btn btn-soft mt-2 h-11 w-full text-ui" disabled={busy} onClick={() => onClose(!away)}>
        {away ? "닫기" : "그만두기"}
      </button>
    </PayDialog>
  );
}

/**
 * 블라썸 안의 시험 결제창: 확인 창처럼 어디서나 화면 가운데에 뜬다(탭 바의 별 칸 위). 바깥·Esc·그만두기는 주문을 거두고
 * 이 창만 닫는다. 결제하기는 서버가 주문을 paid 로 바꾸며 별을 한 번만 넣는다(두 번 눌러도 한 번).
 */
function TestCheckout({ charge, onClose }: { charge: ChargeView; onClose: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<"pay" | "fail" | null>(null);

  const cancel = () => {
    if (busy) return;
    void post(`/stars/charge/${charge.id}/cancel`).catch(() => undefined);
    onClose();
  };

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

  return (
    <PayDialog title="시험 결제" badge="돈이 나가지 않아요" onDismiss={cancel}>
      <ChargeSummary stars={charge.stars} won={charge.won} id={charge.id} />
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
    </PayDialog>
  );
}
