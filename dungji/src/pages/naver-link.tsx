// 둥지 설정의 '네이버' 줄: 이미 들어와 있는 사람이 네이버를 잇거나 끊는다(worker/naver.ts 의 /me/naver).
//
// jarvis 안의 둥지는 프레임이라 네이버 화면을 띄우지 못한다: 미리 받아 둔 주소(한 번만, 5분)를 새 창으로 열고,
// 그 창에서 네이버를 다녀오면 서버가 잇는다. 이 화면으로 돌아오면(창이 다시 보이면) 내 정보를 다시 읽는다.
// jarvis 밖에서 아이디·비밀번호로 들어온 화면은 지금 비밀번호를 한 번 더 받고 이 화면째로 다녀온다.

import { useEffect, useId, useState } from "react";
import type { Me } from "../../shared/api";
import { ApiError, del, get, hashPassword, post } from "../lib/api";
import { naverReady } from "../lib/naver";
import { useToast } from "../lib/toast";

type Link = { url: string; expiresAt: number };

export function NaverLinkRow({ me, onMe }: { me: Me; onMe: (m: Me) => void }) {
  if (!naverReady()) return null;
  if (me.naver) return <Linked me={me} onMe={onMe} />;
  if (me.inside) return <LinkInWindow onMe={onMe} />;
  if (me.hasLogin) return <LinkWithPassword me={me} />;
  return null;
}

function Mark() {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#03C75A] text-white" aria-hidden="true">
      <svg viewBox="0 0 20 20" className="size-3.5">
        <path d="M3.5 2.5h4.3l4.4 6.6V2.5h4.3v15h-4.3L7.8 10.9v6.6H3.5z" fill="currentColor" />
      </svg>
    </span>
  );
}

function Linked({ me, onMe }: { me: Me; onMe: (m: Me) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // 네이버로만 들어오는 계정은 끊으면 들어올 길이 없다.
  const canCut = me.hasLogin || me.via === "jarvis";
  return (
    <div className="flex min-h-[52px] items-center gap-3 rounded-xl bg-glass px-3">
      <Mark />
      <p className="min-w-0 flex-1 text-ui">
        <span className="block font-semibold">네이버 이어짐</span>
        <span className="block text-aside text-dim">현관의 &lsquo;네이버로 로그인&rsquo;으로 들어와요</span>
      </p>
      {canCut && (
        <button
          type="button"
          className="btn btn-pill h-9 min-h-0 text-aside"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await del<{ me: Me }>("/me/naver");
              onMe(r.me);
              toast.show("네이버를 끊었어요");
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

/** jarvis 안: 새 창으로 네이버를 다녀온다. 주소는 미리 받아 두어 누르는 즉시 열린다(늦게 열면 팝업 막기에 걸린다). */
function LinkInWindow({ onMe }: { onMe: (m: Me) => void }) {
  const [link, setLink] = useState<Link | null>(null);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const [away, setAway] = useState(false);

  useEffect(() => {
    let on = true;
    post<Link>("/me/naver").then(
      (r) => on && (setLink(r), setError("")),
      (err) => on && setError(err instanceof ApiError ? err.message : "지금은 네이버를 이을 수 없어요"),
    );
    return () => {
      on = false;
    };
  }, [round]);

  // 주소는 5분이 지나면 못 쓴다: 그 전에 새로 받는다.
  useEffect(() => {
    if (!link) return;
    const timer = setTimeout(() => setRound((n) => n + 1), Math.max(10_000, link.expiresAt - Date.now() - 30_000));
    return () => clearTimeout(timer);
  }, [link]);

  // 네이버 창을 닫고 돌아오면 이어졌는지 다시 읽는다.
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
        <Mark />
        <p className="min-w-0 flex-1 text-ui">
          <span className="block font-semibold">네이버로 들어오기</span>
          <span className="block text-aside text-dim">이으면 비밀번호 없이 네이버로 들어와요</span>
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
      {away && <p className="mt-2 text-aside text-dim">새 창에서 네이버에 들어간 뒤 그 창을 닫고 돌아오세요.</p>}
      {error && (
        <p className="mt-2 text-aside text-reject" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** jarvis 밖에서 아이디·비밀번호로 들어온 화면: 지금 비밀번호를 확인하고 이 화면째로 네이버를 다녀온다. */
function LinkWithPassword({ me }: { me: Me }) {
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
      const r = await post<Link>("/me/naver", { pw: await hashPassword(me.login, pw) });
      location.assign(r.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "지금은 네이버를 이을 수 없어요");
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl bg-glass p-3">
      <div className="flex items-center gap-3">
        <Mark />
        <p className="min-w-0 flex-1 text-ui">
          <span className="block font-semibold">네이버로 들어오기</span>
          <span className="block text-aside text-dim">이으면 비밀번호 없이 네이버로 들어와요</span>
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
            {busy ? "확인하는 중" : "네이버로 가서 잇기"}
          </button>
        </form>
      )}
    </div>
  );
}
