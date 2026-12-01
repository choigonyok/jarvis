// 결제 페이지(/pay/:id): 토스페이먼츠 결제창을 여는 자리이자, 결제를 마치고 돌아오는 자리.
// 로그인 없이 주문 번호로 연다(worker/pay.ts 의 GET·POST /pay/:id). jarvis 안(프레임)에서는 모바일에서 프레임 위 결제창을
// 쓸 수 없어서 별 칸이 이 페이지를 새 창으로 열고(?w=1), 그 창은 아이폰 홈 화면 앱이면 사파리라 블라썸 로그인이 없을 수 있다.
// 열 때마다 서버에 다시 물어(POST /pay/:id/check) 돌아오는 길이 끊긴 결제도 마저 끝낸다.
// 결제위젯 키(gck)면 이 판 안에 토스의 결제 수단·약관을 그리고, 그 아래 단추가 결제를 요청한다.

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PayView } from "../../shared/api";
import { ApiError, post } from "../lib/api";
import { go, useLocation } from "../lib/router";
import { mountTossWidget, requestCardPayment, tossError } from "../lib/toss";
import { Logo } from "../ui/logo";
import { ChargeSummary } from "./pay";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 돌아온 까닭(서버의 code, 토스의 code·message)을 한 줄로 */
function reasonOf(code: string | null, message: string | null) {
  if (code === "PAY_PROCESS_CANCELED") return "결제를 그만뒀어요.";
  const ours: Record<string, string> = {
    no_charge: "주문을 찾지 못했어요.",
    charge_closed: "이미 끝난 주문이에요.",
    bad_amount: "결제 금액이 주문과 달라서 결제하지 않았어요.",
    bad_payment: "결제 내용이 주문과 달라서 별을 넣지 않았어요.",
    pay_off: "지금은 이 결제를 받을 수 없어요.",
  };
  return (code && ours[code]) || message || "결제가 끝나지 않았어요.";
}

export function PayPage({ id }: { id: string }) {
  const loc = useLocation();
  const code = loc.query.get("code");
  const message = loc.query.get("message");
  const w = loc.query.get("w") === "1";
  const [pay, setPay] = useState<PayView | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState<"pay" | "check" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 그려 둔 결제위젯(결제위젯 키일 때) */
  const widget = useRef<Awaited<ReturnType<typeof mountTossWidget>> | null>(null);
  const [widgetReady, setWidgetReady] = useState(false);

  useEffect(() => {
    document.title = "별 충전 · 블라썸";
    post<{ pay: PayView }>(`/pay/${encodeURIComponent(id)}/check`).then(
      (r) => setPay(r.pay),
      () => setMissing(true),
    );
  }, [id]);

  // 결제위젯 키면 결제 수단·약관을 판 안의 두 자리에 그린다(주문이 바뀔 때만 다시)
  const widgetFor = pay?.status === "ready" && pay.kind === "widget" && pay.clientKey ? `${pay.id}:${pay.clientKey}:${pay.won}` : null;
  useEffect(() => {
    if (!widgetFor || !pay?.clientKey) return;
    let gone = false;
    widget.current = null;
    setWidgetReady(false);
    mountTossWidget({ clientKey: pay.clientKey, won: pay.won, methods: "#toss-methods", agreement: "#toss-agreement" }).then(
      (w) => {
        if (gone) return;
        widget.current = w;
        setWidgetReady(true);
      },
      (err) => !gone && setError(tossError(err)),
    );
    return () => {
      gone = true;
    };
  }, [widgetFor]); // widgetFor 가 주문·키·금액을 담는다: 같은 주문을 다시 읽어도 다시 그리지 않는다

  const open = async () => {
    if (!pay?.clientKey || busy) return;
    if (pay.kind === "widget" && !widget.current) return;
    setBusy("pay");
    setError(null);
    try {
      if (pay.kind === "widget") await widget.current!.request({ id: pay.id, orderName: pay.orderName, w });
      else await requestCardPayment({ clientKey: pay.clientKey, id: pay.id, won: pay.won, orderName: pay.orderName, w });
    } catch (err) {
      setError(tossError(err));
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    if (busy) return;
    setBusy("check");
    setError(null);
    try {
      const r = await post<{ pay: PayView }>(`/pay/${encodeURIComponent(id)}/check`);
      setPay(r.pay);
      if (r.pay.status === "ready") setError("아직 결제가 끝나지 않았어요.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "결제를 확인하지 못했어요.");
    } finally {
      setBusy(null);
    }
  };

  /** 블라썸으로 돌아가기(이 창에서 연 결제) 또는 '이 창은 닫아도 돼요'(jarvis 밖 새 창) */
  const back = w ? (
    <p className="mt-4 text-aside text-dim">이 창은 닫아도 돼요. jarvis 의 블라썸으로 돌아가면 결과가 보여요.</p>
  ) : (
    <button type="button" className="btn btn-raised mt-4 h-12 w-full text-ui" onClick={() => go(pay?.back ?? "/")}>
      블라썸으로 돌아가기
    </button>
  );

  let body: ReactNode;
  if (missing)
    body = (
      <Card title="주문을 찾지 못했어요" badge={null}>
        <p className="mt-2 text-body text-dim">블라썸의 별 칸에서 다시 충전해 주세요.</p>
        {back}
      </Card>
    );
  else if (!pay) body = <p className="text-body text-dim">주문을 불러오는 중</p>;
  else {
    const badge = pay.test ? "테스트 · 돈이 나가지 않아요" : null;
    if (pay.status === "paid")
      body = (
        <Card title={`별 ${pay.stars}개를 받았어요`} badge={badge}>
          <ChargeSummary stars={pay.stars} won={pay.won} id={pay.id} done />
          {back}
        </Card>
      );
    else if (pay.status !== "ready")
      body = (
        <Card title="결제하지 못했어요" badge={badge}>
          <p className="mt-2 text-body">{reasonOf(code, message)} 별은 그대로예요.</p>
          {back}
        </Card>
      );
    else if (pay.via !== "toss" || !pay.clientKey)
      body = (
        <Card title="여기서 결제할 수 없는 주문이에요" badge={badge}>
          <p className="mt-2 text-body text-dim">블라썸의 별 칸에서 다시 충전해 주세요.</p>
          {back}
        </Card>
      );
    else
      body = (
        <Card title="별 충전" badge={badge} wide={pay.kind === "widget"}>
          <ChargeSummary stars={pay.stars} won={pay.won} id={pay.id} />
          {code && (
            <p role="alert" className="mt-3 text-aside text-reject">
              {reasonOf(code, message)}
            </p>
          )}
          {pay.kind === "widget" ? (
            // 토스가 그리는 결제 수단·약관(흰 바탕): 낮·밤 어느 화면에서도 그 판 그대로 보이게 흰 판에 담는다
            <div className="mt-4 overflow-hidden rounded-xl bg-white">
              <div id="toss-methods" />
              <div id="toss-agreement" />
            </div>
          ) : null}
          <p className="mt-3 text-aside text-dim">
            {pay.kind === "widget" ? "결제 정보는 토스페이먼츠 창에만 적고 블라썸에는 남지 않아요." : "결제는 토스페이먼츠 결제창에서 해요. 결제 정보는 블라썸에 남지 않아요."}
          </p>
          {error && (
            <p role="alert" className="mt-2 text-aside text-reject">
              {error}
            </p>
          )}
          <button
            type="button"
            className="btn btn-approve mt-4 h-12 w-full text-ui"
            disabled={busy !== null || (pay.kind === "widget" && !widgetReady)}
            onClick={() => void open()}
          >
            {busy === "pay" ? "결제창을 여는 중" : pay.kind === "widget" && !widgetReady ? "결제 수단을 불러오는 중" : `${won(pay.won)} 결제하기`}
          </button>
          {code && (
            <button type="button" className="btn btn-raised mt-2 h-11 w-full text-ui" disabled={busy !== null} onClick={() => void check()}>
              {busy === "check" ? "확인하는 중" : "결제 확인하기"}
            </button>
          )}
          {!w && (
            <button type="button" className="btn btn-soft mt-2 h-11 w-full text-ui" disabled={busy !== null} onClick={() => go(pay.back ?? "/")}>
              블라썸으로 돌아가기
            </button>
          )}
        </Card>
      );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center bg-background px-4 pt-[max(40px,env(safe-area-inset-top))] pb-10 text-foreground">
      <Logo className="mb-6 h-8 w-auto" />
      {body}
    </main>
  );
}

function Card({ title, badge, wide = false, children }: { title: string; badge: string | null; wide?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className={`sheet ${wide ? "" : "is-small"} w-full px-5 pt-5 pb-5`}>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-title font-semibold">{title}</h1>
        {badge && <span className="shrink-0 rounded-full border border-edge px-2.5 py-1 text-meta text-dim">{badge}</span>}
      </div>
      {children}
    </section>
  );
}
