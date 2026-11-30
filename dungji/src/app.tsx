import { useEffect, useState } from "react";
import type { Me } from "../shared/api";
import { get } from "./lib/api";
import { CallProvider } from "./lib/call";
import { LiveProvider } from "./lib/live";
import { setOauthReady, takeOauthMark } from "./lib/oauth";
import { go, useLocation } from "./lib/router";
import { ToastProvider, useToast } from "./lib/toast";
import { ConfirmProvider } from "./ui/confirm";
import { AuthPage } from "./pages/Auth";
import { HomePage } from "./pages/Home";
import { isProvider, PROVIDER_TEXT, type Provider } from "../shared/oauth";

/** 둥지 설정에서 네이버·Google 을 이으러 다녀온 뒤(worker/oauth.ts): 어떻게 됐는지 한 줄 알리고 주소의 표시를 지운다. */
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
  const loc = useLocation();

  useEffect(() => {
    get<{ me: Me | null; oauth?: unknown[] }>("/me")
      .then((r) => {
        const list = (r.oauth ?? []).filter(isProvider);
        setOauth(list);
        setOauthReady(list);
        setMe(r.me);
      })
      .catch(() => setMe(null));
  }, []);

  // 로그인했으면 첫 화면은 우리 둥지
  useEffect(() => {
    if (me && !loc.path.startsWith("/h/")) go(`/h/${me.home}`, { replace: true });
  }, [me, loc.path]);

  if (me === undefined) return <div className="min-h-dvh" aria-busy="true" />;

  if (!me)
    return (
      <ToastProvider>
        <AuthPage onDone={(m) => setMe(m)} providers={oauth} />
      </ToastProvider>
    );

  const slug = loc.path.startsWith("/h/") ? decodeURIComponent(loc.path.slice(3).split("/")[0]) : me.home;
  return (
    <ToastProvider>
      <LinkNote />
      <ConfirmProvider>
        <LiveProvider enabled>
          <CallProvider partner={me.partner}>
            <HomePage key={slug} slug={slug} me={me} onMe={setMe} />
          </CallProvider>
        </LiveProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}
