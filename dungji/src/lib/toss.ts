// 토스페이먼츠 결제창(SDK v2)을 연다. SDK 는 처음 쓸 때만 받는다(블라썸의 다른 화면은 받지 않는다).
// 카드·계좌 같은 결제 정보는 토스의 창에만 적히고 블라썸에는 오지 않는다. 결제를 마치면 토스가 successUrl(서버, worker/pay.ts)로 돌려보내고,
// 서버가 승인한 뒤 결제 페이지(/pay/:id)로 보낸다. 폰은 이 페이지째로 토스로 가고, 넓은 화면은 페이지 위에 뜬다.
// 모바일에서는 프레임(jarvis 안) 위에서 결제창을 부르면 안 돼서, jarvis 안에서는 이것을 새 창의 결제 페이지에서 부른다.
//
// 키가 둘이다(worker/paymode.ts): 'API 개별 연동 키'(ck)는 결제창(payment()), '결제위젯 연동 키'(gck)는 결제위젯(widgets() -
// 결제 페이지에 결제 수단과 약관을 그리고 그 아래 단추로 결제를 요청한다).

const SDK = "https://js.tosspayments.com/v2/standard";

interface TossPaymentRequest {
  method: "CARD";
  amount: { currency: "KRW"; value: number };
  orderId: string;
  orderName: string;
  successUrl: string;
  failUrl: string;
  card: { flowMode: "DEFAULT"; useEscrow: boolean; useCardPoint: boolean; useAppCardOnly: boolean };
}

interface TossWidgets {
  setAmount(amount: { currency: "KRW"; value: number }): Promise<void>;
  renderPaymentMethods(opts: { selector: string; variantKey?: string }): Promise<unknown>;
  renderAgreement(opts: { selector: string; variantKey?: string }): Promise<unknown>;
  requestPayment(req: { orderId: string; orderName: string; successUrl: string; failUrl: string }): Promise<unknown>;
}

interface TossFactory {
  (clientKey: string): {
    payment(opts: { customerKey: string }): { requestPayment(req: TossPaymentRequest): Promise<unknown> };
    widgets(opts: { customerKey: string }): TossWidgets;
  };
  ANONYMOUS?: string;
}

let loading: Promise<TossFactory> | null = null;

function loadToss(): Promise<TossFactory> {
  const ready = (window as { TossPayments?: TossFactory }).TossPayments;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<TossFactory>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK;
    s.async = true;
    s.onload = () => {
      const f = (window as { TossPayments?: TossFactory }).TossPayments;
      if (f) resolve(f);
      else reject(new Error("토스페이먼츠 결제창을 불러오지 못했어요."));
    };
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error("토스페이먼츠 결제창을 불러오지 못했어요. 연결을 확인하고 다시 눌러 주세요."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** 토스 결제창의 오류를 사람의 말로(SDK 오류는 message 를 갖는다) */
export function tossError(err: unknown) {
  const e = err as { code?: string; message?: string } | null;
  if (e?.code === "USER_CANCEL" || e?.code === "PAY_PROCESS_CANCELED") return "결제를 그만뒀어요.";
  return e?.message || "토스페이먼츠 결제창을 열지 못했어요.";
}

/** 비회원 손님: SDK 의 상수, 없으면 문서의 문자열 */
const anonymous = (f: TossFactory) => f.ANONYMOUS ?? "ANONYMOUS";

/**
 * 토스가 돌려보낼 곳: 이 주소(origin)의 서버. 실패·닫기는 주문 번호를 주지 않을 때가 있어 charge 로 붙인다.
 * w 는 jarvis 밖에 따로 연 창이라는 표시: 결제 페이지가 '이 창은 닫아도 돼요'라고 말한다.
 */
function returnUrls(id: string, w?: boolean) {
  const origin = location.origin;
  return {
    successUrl: `${origin}/api/pay/toss/success${w ? "?w=1" : ""}`,
    failUrl: `${origin}/api/pay/toss/fail?charge=${encodeURIComponent(id)}${w ? "&w=1" : ""}`,
  };
}

/** 결제창(API 개별 연동 키)으로 카드 결제를 연다. 주문 번호는 서버가 만든 충전 주문의 id(무작위 16자)다. */
export async function requestCardPayment(p: { clientKey: string; id: string; won: number; orderName: string; w?: boolean }) {
  const TossPayments = await loadToss();
  const payment = TossPayments(p.clientKey).payment({ customerKey: anonymous(TossPayments) });
  await payment.requestPayment({
    method: "CARD",
    amount: { currency: "KRW", value: p.won },
    orderId: p.id,
    orderName: p.orderName,
    ...returnUrls(p.id, p.w),
    card: { flowMode: "DEFAULT", useEscrow: false, useCardPoint: false, useAppCardOnly: false },
  });
}

/**
 * 결제위젯(결제위젯 연동 키)을 결제 페이지에 그린다: 금액을 정하고 결제 수단·약관을 두 자리(CSS 선택자)에 그린 뒤,
 * 단추가 부를 request 를 돌려준다. 약관에 동의하지 않았으면 request 가 토스의 오류로 멈춘다(tossError 로 보인다).
 */
export async function mountTossWidget(p: { clientKey: string; won: number; methods: string; agreement: string }) {
  const TossPayments = await loadToss();
  const widgets = TossPayments(p.clientKey).widgets({ customerKey: anonymous(TossPayments) });
  await widgets.setAmount({ currency: "KRW", value: p.won });
  await Promise.all([widgets.renderPaymentMethods({ selector: p.methods }), widgets.renderAgreement({ selector: p.agreement })]);
  return {
    request: (q: { id: string; orderName: string; w?: boolean }) => widgets.requestPayment({ orderId: q.id, orderName: q.orderName, ...returnUrls(q.id, q.w) }),
  };
}
