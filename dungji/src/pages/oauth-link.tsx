// 둥지 설정의 '네이버'·'Google' 줄: 이미 들어와 있는 사람이 그 계정을 잇거나 끊는다(worker/oauth.ts 의 /me/<공급자>).
//
// jarvis 안의 둥지는 프레임이라 로그인 화면을 띄우지 못한다: 미리 받아 둔 주소(한 번만, 5분)를 새 창으로 열고,
// 그 창에서 다녀오면 서버가 잇는다. 이 화면으로 돌아오면(창이 다시 보이면) 내 정보를 다시 읽는다.
// jarvis 밖에서 아이디·비밀번호로 들어온 화면은 지금 비밀번호를 한 번 더 받고 이 화면째로 다녀온다.

import { useEffect, useId, useState } from "react";
import type { Me } from "../../shared/api";
import { PROVIDER_TEXT, type Provider } from "../../shared/oauth";
import { ApiError, del, get, hashPassword, post } from "../lib/api";
import { oauthReady } from "../lib/oauth";
import { useToast } from "../lib/toast";
import { ProviderMark } from "../ui/oauth-marks";

type Link = { url: string; expiresAt: number };

/** 켜져 있는 공급자마다 한 줄. 이을 길이 없는 줄(밖에서 다른 계정으로만 들어온 화면의 아직 안 이은 줄)은 서지 않는다. */
export function OauthLinkRows({ me, onMe }: { me: Me; onMe: (m: Me) => void }) {
  const rows = oauthReady()
    .map((p) => (me[p] ? <Linked key={p} p={p} me={me} onMe={onMe} /> : me.inside ? <LinkInWindow key={p} p={p} onMe={onMe} /> : me.hasLogin ? <LinkWithPassword key={p} p={p} me={me} /> : null))
    .filter(Boolean);
  return rows.length ? <div className="space-y-2">{rows}</div> : null;
}

function Mark({ p }: { p: Provider }) {
  return (
    <span
      className={`grid size-9 shrink-0 place-items-center rounded-full ${p === "naver" ? "bg-[#03C75A] text-white" : "border border-[#747775] bg-white"}`}
      aria-hidden="true"
    >
      <ProviderMark provider={p} className={p === "naver" ? "size-3.5" : "size-[18px]"} />
    </span>
  );
}

function Linked({ p, me, onMe }: { p: Provider; me: Me; onMe: (m: Me) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const t = PROVIDER_TEXT[p];
  // 이것으로만 들어오는 계정은 끊으면 들어올 길이 없다.
  const canCut = me.hasLogin || me.via === "jarvis" || (["naver", "google"] as const).some((o) => o !== p && me[o]);
  return (
    <div className="flex min-h-[52px] items-center gap-3 rounded-xl bg-glass px-3">
      <Mark p={p} />
      <p className="min-w-0 flex-1 text-ui">
        <span className="block font-semibold">{t.name} 이어짐</span>
        <span className="block text-aside text-dim">현관의 &lsquo;{t.login}&rsquo;으로 들어와요</span>
      </p>
      {canCut && (
        <button
          type="button"
          className="btn btn-pill h-9 min-h-0 text-aside"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await del<{ me: Me }>(`/me/${p}`);
              onMe(r.me);
              toast.show(`${t.obj} 끊었어요`);
            } catch (err) {
              toast.show(err instanceof ApiError ? err.message : "끊지 못했어요. 다시 해 주세요");
              setBusy(false);
            }
          }}
        >
          끊기
        </button>
      )}
    </div>
  );
}

/** jarvis 안: 새 창으로 다녀온다. 주소는 미리 받아 두어 누르는 즉시 열린다(늦게 열면 팝업 막기에 걸린다). */
function LinkInWindow({ p, onMe }: { p: Provider; onMe: (m: Me) => void }) {
  const t = PROVIDER_TEXT[p];
  const [link, setLink] = useState<Link | null>(null);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const [away, setAway] = useState(false);

  useEffect(() => {
    let on = true;
    post<Link>(`/me/${p}`).then(
      (r) => on && (setLink(r), setError("")),
      (err) => on && setError(err instanceof ApiError ? err.message : `지금은 ${t.obj} 이을 수 없어요`),
    );
    return () => {
      on = false;
    };
  }, [round, p, t.obj]);

  // 주소는 5분이 지나면 못 쓴다: 그 전에 새로 받는다.
  useEffect(() => {
    if (!link) return;
    const timer = setTimeout(() => setRound((n) => n + 1), Math.max(10_000, link.expiresAt - Date.now() - 30_000));
    return () => clearTimeout(timer);
  }, [link]);

  // 로그인 창을 닫고 돌아오면 이어졌는지 다시 읽는다.
  useEffect(() => {
    if (!away) return;
    const back = () => {
      if (document.visibilityState !== "visible") return;
      void get<{ me: Me | null }>("/me").then((r) => r.me && onMe(r.me), () => undefined);
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [away, onMe]);

  return (
    <div className="rounded-xl bg-glass p-3">
      <div className="flex items-center gap-3">
        <Mark p={p} />
        <p className="min-w-0 flex-1 text-ui">
          <span className="block font-semibold">{t.by} 들어오기</span>
          <span className="block text-aside text-dim">이으면 비밀번호 없이 {t.by} 들어와요</span>
        </p>
        {link ? (
          <a
            className="btn btn-raised h-10 min-h-0 shrink-0 px-4 text-ui"
            href={link.url}
            target="_blank"
            rel="noopener"
            onClick={() => {
              setAway(true);
              // 쓴 주소는 다시 못 쓴다: 다음 번을 위해 새로 받는다.
              setTimeout(() => setRound((n) => n + 1), 1000);
            }}
          >
            잇기
          </a>
        ) : (
          <span className="btn btn-raised h-10 min-h-0 shrink-0 px-4 text-ui opacity-50" aria-disabled="true">
            잇기
          </span>
        )}
      </div>
      {away && <p className="mt-2 text-aside text-dim">새 창에서 {t.name}에 들어간 뒤 그 창을 닫고 돌아오세요.</p>}
      {error && (
        <p className="mt-2 text-aside text-reject" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** jarvis 밖에서 아이디·비밀번호로 들어온 화면: 지금 비밀번호를 확인하고 이 화면째로 다녀온다. */
function LinkWithPassword({ p, me }: { p: Provider; me: Me }) {
  const t = PROVIDER_TEXT[p];
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await post<Link>(`/me/${p}`, { pw: await hashPassword(me.login, pw) });
      location.assign(r.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `지금은 ${t.obj} 이을 수 없어요`);
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl bg-glass p-3">
      <div className="flex items-center gap-3">
        <Mark p={p} />
        <p className="min-w-0 flex-1 text-ui">
          <span className="block font-semibold">{t.by} 들어오기</span>
          <span className="block text-aside text-dim">이으면 비밀번호 없이 {t.by} 들어와요</span>
        </p>
        {!open && (
          <button type="button" className="btn btn-raised h-10 min-h-0 shrink-0 px-4 text-ui" onClick={() => setOpen(true)}>
            잇기
          </button>
        )}
      </div>
      {open && (
        <form onSubmit={go} className="mt-3 space-y-2">
          <label htmlFor={`${id}-pw`} className="block text-ui font-semibold">
            지금 비밀번호
          </label>
          <input id={`${id}-pw`} className="field" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required autoFocus />
          {error && (
            <p className="text-aside text-reject" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-approve h-11 w-full" disabled={busy}>
            {busy ? "확인하는 중" : `${t.name}에 가서 잇기`}
          </button>
        </form>
      )}
    </div>
  );
}
