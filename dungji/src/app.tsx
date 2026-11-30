import { useEffect, useState } from "react";
import type { Me } from "../shared/api";
import { get } from "./lib/api";
import { CallProvider } from "./lib/call";
import { LiveProvider } from "./lib/live";
import { setNaverReady } from "./lib/naver";
import { go, useLocation } from "./lib/router";
import { ToastProvider, useToast } from "./lib/toast";
import { ConfirmProvider } from "./ui/confirm";
import { AuthPage } from "./pages/Auth";
import { HomePage } from "./pages/Home";

/** 둥지 설정에서 네이버를 이으러 다녀온 뒤(worker/naver.ts): 어떻게 됐는지 한 줄 알리고 주소의 표시를 지운다. */
const LINK_NOTES: Record<string, string> = {
  linked: "네이버를 이었어요. 다음부터 네이버로 들어와요",
  taken: "이미 다른 블라썸 계정에 이어진 네이버예요",
  fail: "네이버에서 확인하지 못했어요. 다시 해 주세요",
};

function NaverLinkNote() {
  const toast = useToast();
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const mark = q.get("naver");
    if (!mark) return;
    q.delete("naver");
    history.replaceState(history.state, "", location.pathname + (q.size ? `?${q}` : ""));
    if (LINK_NOTES[mark]) toast.show(LINK_NOTES[mark]);
  }, [toast]);
  return null;
}

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  /** 현관에 네이버로 들어오기를 보일까 */
  const [naver, setNaver] = useState(false);
  const loc = useLocation();

  useEffect(() => {
    get<{ me: Me | null; naver?: boolean }>("/me")
      .then((r) => {
        setNaver(Boolean(r.naver));
        setNaverReady(Boolean(r.naver));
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
        <AuthPage onDone={(m) => setMe(m)} naver={naver} />
      </ToastProvider>
    );

  const slug = loc.path.startsWith("/h/") ? decodeURIComponent(loc.path.slice(3).split("/")[0]) : me.home;
  return (
    <ToastProvider>
      <NaverLinkNote />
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
