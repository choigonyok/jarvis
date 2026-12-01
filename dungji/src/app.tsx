import { lazy, Suspense, useEffect, useState } from "react";
import type { Me } from "../shared/api";
import { ApiError, get } from "./lib/api";
import { Bgm } from "./lib/bgm";
import { CallProvider } from "./lib/call";
import { LiveProvider } from "./lib/live";
import { setOauthReady, takeOauthMark } from "./lib/oauth";
import { go, useLocation } from "./lib/router";
import { ToastProvider, useToast } from "./lib/toast";
import { ConfirmProvider } from "./ui/confirm";
// 현관과 블라썸 안은 따로 받는다: 현관에서는 방 그림·시트 코드가 필요 없다.
// 배포 사이에 옛 화면이 지금은 없는 조각을 부르면 한 번 새로 연다(index.html 의 묶음 실패 처리와 같은 표).
// 페이지를 떠나는 중에 끊긴 받기는 실패가 아니다(다음 화면이 곧 뜬다): 그동안은 받는 중인 화면으로 둔다.
let leaving = false;
if (typeof window !== "undefined") {
  addEventListener("beforeunload", () => (leaving = true));
  addEventListener("pagehide", () => (leaving = true));
}
const fresh = <T,>(load: () => Promise<T>) => () =>
  load().catch((err) => {
    if (leaving) return new Promise<T>(() => undefined);
    try {
      if (!sessionStorage.getItem("dungji:reloaded")) {
        sessionStorage.setItem("dungji:reloaded", "1");
        location.reload();
        return new Promise<T>(() => undefined);
      }
    } catch {
      // 저장소를 못 쓰면 다시 열지 않는다(되풀이를 막을 수 없다)
    }
    throw err;
  });
const AuthPage = lazy(fresh(() => import("./pages/Auth").then((m) => ({ default: m.AuthPage }))));
const HomePage = lazy(fresh(() => import("./pages/Home").then((m) => ({ default: m.HomePage }))));
/** 결제 페이지(/pay/:id): 로그인 없이 주문 번호로 연다(토스 결제창을 여는 자리이자 돌아오는 자리) */
const PayPage = lazy(fresh(() => import("./pages/checkout").then((m) => ({ default: m.PayPage }))));

/** 앱을 받는 동안의 화면: index.html 의 첫 화면과 같다(바탕색과 두 송이) */
function Boot() {
  return (
    <div className="boot" aria-busy="true" aria-label="블라썸을 여는 중">
      <img src="/favicon.svg" alt="" />
    </div>
  );
}
import { isProvider, PROVIDER_TEXT, type Provider } from "../shared/oauth";

/** 블라썸 설정에서 네이버·Google 을 이으러 다녀온 뒤(worker/oauth.ts): 어떻게 됐는지 한 줄 알리고 주소의 표시를 지운다. */
function LinkNote() {
  const toast = useToast();
  useEffect(() => {
    const { why, via } = takeOauthMark();
    if (!via) return;
    const t = PROVIDER_TEXT[via];
    const note: Record<string, string> = {
      linked: `${t.obj} 이었어요. 다음부터 ${t.by} 들어와요`,
      taken: `이미 다른 블라썸 계정에 이어진 ${t.name} 계정이에요`,
      fail: `${t.name}에서 확인하지 못했어요. 다시 해 주세요`,
    };
    if (note[why]) toast.show(note[why]);
  }, [toast]);
  return null;
}

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  /** 현관에 단추를 세울 다른 계정 로그인 */
  const [oauth, setOauth] = useState<Provider[]>([]);
  /** 첫 물음이 실패한 까닭: 현관이 그렇게 말하고 다시 시도하게 한다(연결이 다시 이어지면 저절로 다시 묻는다) */
  const [failed, setFailed] = useState<"offline" | "down" | null>(null);
  const [tries, setTries] = useState(0);
  const loc = useLocation();

  useEffect(() => {
    get<{ me: Me | null; oauth?: unknown[] }>("/me")
      .then((r) => {
        const list = (r.oauth ?? []).filter(isProvider);
        setOauth(list);
        setOauthReady(list);
        setFailed(null);
        setMe(r.me);
      })
      .catch((err) => {
        setFailed(err instanceof ApiError && err.code === "offline" ? "offline" : "down");
        setMe(null);
      });
  }, [tries]);

  useEffect(() => {
    if (failed !== "offline") return;
    const again = () => setTries((n) => n + 1);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [failed]);

  // 로그인했으면 첫 화면은 우리 블라썸(결제 페이지는 그대로)
  useEffect(() => {
    if (me && !loc.path.startsWith("/h/") && !loc.path.startsWith("/pay/")) go(`/h/${me.home}`, { replace: true });
  }, [me, loc.path]);

  if (loc.path.startsWith("/pay/"))
    return (
      <ToastProvider>
        <Suspense fallback={<Boot />}>
          <PayPage id={decodeURIComponent(loc.path.slice(5).split("/")[0])} />
        </Suspense>
      </ToastProvider>
    );

  if (me === undefined) return <Boot />;

  if (!me)
    return (
      <ToastProvider>
        <Suspense fallback={<Boot />}>
          <AuthPage onDone={(m) => setMe(m)} providers={oauth} failed={failed} onRetry={() => setTries((n) => n + 1)} />
        </Suspense>
      </ToastProvider>
    );

  const slug = loc.path.startsWith("/h/") ? decodeURIComponent(loc.path.slice(3).split("/")[0]) : me.home;
  return (
    <ToastProvider>
      <LinkNote />
      <ConfirmProvider>
        <LiveProvider enabled>
          <CallProvider partner={me.partner}>
            <Bgm />
            <Suspense fallback={<Boot />}>
              <HomePage key={slug} slug={slug} me={me} onMe={setMe} />
            </Suspense>
          </CallProvider>
        </LiveProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}
