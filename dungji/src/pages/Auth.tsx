// 현관(들어가기·가입). jarvis 밖에서 블라썸을 여는 사람이 처음 보는 화면: 로고, 해 질 녘의 해와 방(entry-scene.tsx),
// 큰 제목 한 줄과 네이버·Google 단추. 패드부터는 해와 방을 크게 깔고, 글과 단추는 그림의 오른쪽 아래를 덮으며 뜬 카드에
// 든다(DESIGN.md '현관', styles.css 의 '현관').
// 블라썸에는 아이디·비밀번호가 없다: 네이버나 Google 계정으로 들어오고(worker/oauth.ts), 처음 보는 계정이면 판이
// 블라썸을 어떻게 시작할지 묻는다.

import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import type { Me } from "../../shared/api";
import { isProvider, PROVIDER_TEXT, type Provider } from "../../shared/oauth";
import { ApiError, del, get, post } from "../lib/api";
import { takeOauthMark } from "../lib/oauth";
import { Logo } from "../ui/logo";
import { ProviderMark } from "../ui/oauth-marks";
import { EntryScene } from "./entry-scene";

/** 처음 보는 계정이 돌아왔을 때 판의 제목 */
const HI: Record<Provider, string> = { naver: "네이버로 확인했어요", google: "Google 계정으로 확인했어요" };

/** 네이버·Google 에 다녀온 뒤 서버가 주소에 붙여 보내는 까닭(worker/oauth.ts 의 back). cancel 은 말없이 돌아온다. */
function noteOf(why: string, via: Provider | null) {
  if (!via) return "";
  const t = PROVIDER_TEXT[via];
  const notes: Record<string, string> = {
    off: `${t.by} 들어오기는 아직 준비 중이에요.`,
    expired: `${t.name}에 다녀오는 사이 시간이 지났어요. 한 번 더 눌러 주세요.`,
    fail: `${t.name}에서 확인하지 못했어요. 잠시 뒤에 다시 해 주세요.`,
    taken: `이 ${t.name} 계정은 이미 다른 블라썸 계정에 이어져 있어요.`,
    nobody: `이 ${t.name} 계정으로 쓰던 블라썸은 없어요. 처음이라면 아래 단추로 새로 시작해 주세요.`,
  };
  return notes[why] ?? "";
}

/** 로그인을 시작하는 주소: 들어간 뒤 볼 이웃 블라썸과 초대 코드를 들고 간다. */
function oauthStart(p: Provider, invite: string, keep = false) {
  const q = new URLSearchParams();
  if (keep) q.set("keep", "1");
  if (location.pathname.startsWith("/h/")) q.set("next", location.pathname);
  if (invite) q.set("invite", invite);
  return `/api/auth/${p}/start${q.size ? `?${q}` : ""}`;
}

const codeOf = (code: string) => code.trim().toUpperCase();

type Invite = { home: string; by: string | null };
/** 초대 코드를 찾은 결과: 여섯 글자가 아니면 idle, 서버에 묻는 동안 looking, 있으면 found, 없는 코드면 none */
type Lookup = { at: "idle" } | { at: "looking" } | { at: "found"; invite: Invite } | { at: "none" };

/** 초대 코드가 어느 블라썸의 것인지(worker 의 GET /invite/:code). 지금 적힌 코드의 답만 쓴다. */
function useInvite(code: string): Lookup {
  const c = codeOf(code);
  const ready = /^[A-Z0-9]{6}$/.test(c);
  const [got, setGot] = useState<{ code: string; lookup: Lookup } | null>(null);
  useEffect(() => {
    if (!ready) return;
    let on = true;
    get<{ invite: Invite }>(`/invite/${c}`).then(
      (r) => on && setGot({ code: c, lookup: { at: "found", invite: r.invite } }),
      () => on && setGot({ code: c, lookup: { at: "none" } }),
    );
    return () => {
      on = false;
    };
  }, [c, ready]);
  if (!ready) return { at: "idle" };
  return got?.code === c ? got.lookup : { at: "looking" };
}

export function AuthPage({ onDone, providers = [] }: { onDone: (me: Me) => void; /** 단추를 세울 다른 계정 로그인(켜져 있는 것) */ providers?: readonly Provider[] }) {
  const invited = new URLSearchParams(location.search).get("invite") ?? "";
  const [mark] = useState(takeOauthMark);
  /** 네이버·Google 에서 방금 확인한 처음 보는 계정(별명). undefined 면 묻는 중. */
  const [pending, setPending] = useState<{ provider: Provider; nickname: string } | null | undefined>(mark.why === "new" ? undefined : null);
  const [note, setNote] = useState(noteOf(mark.why, mark.via));
  /** 초대 코드 칸을 열었나(초대 링크로 온 사람은 이미 코드가 있다) */
  const [asking, setAsking] = useState(false);
  const [code, setCode] = useState("");
  const lookup = useInvite(invited || (asking ? code : ""));
  const title = useId();
  const codeRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  // 프레임(jarvis 안) 속에서는 네이버·Google 화면이 뜨지 않는다. jarvis 사람은 jarvis 에서 블라썸을 다시 열면 입장권으로 들어온다.
  const framed = window.top !== window.self;
  const shown = framed ? [] : providers;
  /** 단추가 들고 갈 초대 코드: 링크의 코드, 아니면 적어서 찾은 코드 */
  const carry = invited || (asking && lookup.at === "found" ? codeOf(code) : "");
  /** 초대 코드를 적는 중: 폰에서는 그림을 줄이고 부제를 접어 칸과 단추를 위로 올린다 */
  const coding = asking && !invited && !pending;

  // 코드를 찾으면 손을 첫 단추로 옮긴다. 폰은 키보드가 내려가 초대장과 단추가 함께 보이고, 키보드로는 바로 들어간다.
  // 칸에 손이 있을 때만 옮긴다(이미 다른 곳을 누른 사람의 손은 뺏지 않는다).
  useEffect(() => {
    if (lookup.at !== "found" || document.activeElement !== codeRef.current) return;
    fieldRef.current?.parentElement?.querySelector<HTMLElement>(".entry-oauths a")?.focus();
  }, [lookup.at]);

  // 폰에서 코드를 적는 동안 칸과 그 아래 알림(초대장·오류)이 키보드 위에 보이게 한다. 사파리는 칸만 겨우 보이게 올리고,
  // iOS 26 의 주소창 알약은 키보드 위를 덮으면서 visualViewport 에 잡히지 않아 그만큼(64px) 더 띄운다.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !coding) return;
    const fit = () => {
      const field = fieldRef.current;
      if (!field || document.activeElement !== codeRef.current || !matchMedia("(width < 48rem)").matches) return;
      const r = field.getBoundingClientRect();
      const over = r.bottom - (vv.offsetTop + vv.height - 64);
      const room = r.top - vv.offsetTop - 12;
      if (over > 0 && room > 0) window.scrollBy({ top: Math.min(over, room), behavior: "smooth" });
    };
    const t = window.setTimeout(fit, 50);
    vv.addEventListener("resize", fit);
    return () => {
      window.clearTimeout(t);
      vv.removeEventListener("resize", fit);
    };
  }, [coding, lookup.at]);

  useEffect(() => {
    if (pending !== undefined) return;
    get<{ provider: string; nickname: string }>("/auth/pending").then(
      (r) => setPending(isProvider(r.provider) ? { provider: r.provider, nickname: r.nickname } : null),
      () => {
        setPending(null);
        setNote(noteOf("expired", mark.via));
      },
    );
  }, [pending, mark.via]);

  function leavePending() {
    void del("/auth/pending").catch(() => undefined);
    setPending(null);
  }

  return (
    <div className={`entry${pending ? " is-form" : ""}${coding ? " is-code" : ""}`}>
      <div className="entry-side">
        <Logo className="entry-brand" />
        <EntryScene />
      </div>
      <main className="entry-panel">
        <div className="entry-panel-main" aria-busy={pending === undefined || undefined}>
          {pending === undefined ? (
            <div className="entry-wait" />
          ) : pending ? (
            <>
              <h1 className="sr-only">블라썸</h1>
              <div className="entry-card">
                <OauthSignupForm onDone={onDone} invited={invited} provider={pending.provider} others={shown.filter((p) => p !== pending.provider)} nickname={pending.nickname} onLeave={leavePending} />
              </div>
            </>
          ) : (
            <section className="entry-start" aria-labelledby={title}>
              <h1 id={title} className="entry-title">
                {invited ? (
                  "초대받았어요"
                ) : (
                  <>
                    해 질 무렵,
                    <br />
                    같이 돌아오는 방
                  </>
                )}
              </h1>
              {invited ? (
                // 초대 링크로 왔다: 찾으면 초대장 한 장(어느 블라썸에 누가 불렀는지), 답이 오면 화면 낭독기도 읽는다
                <div className="entry-invited" aria-live="polite">
                  {lookup.at === "found" ? (
                    <InviteSlip invite={lookup.invite}>네이버나 Google 계정으로 들어오면 함께 살아요.</InviteSlip>
                  ) : (
                    <p className="entry-sub">
                      {lookup.at === "none" ? "이 초대 링크로는 블라썸을 찾지 못했어요. 상대에게 새 링크를 받아 주세요." : "네이버나 Google 계정으로 들어오면 초대한 블라썸에 함께 살아요."}
                    </p>
                  )}
                </div>
              ) : (
                <p className="entry-sub">
                  둘이 꾸미고 돌보는 작은 방이에요.
                  <br />
                  일기를 함께 쓰고, 이웃 커플의 방에 놀러 가요.
                </p>
              )}
              <div className="entry-actions">
                {note && (
                  <p className="entry-note is-bad" role="alert">
                    {note}
                  </p>
                )}
                {coding && (
                  <InviteCodeField
                    fieldRef={fieldRef}
                    inputRef={codeRef}
                    lookup={lookup}
                    after="아래 단추로 들어오면 함께 살아요."
                    value={code}
                    onChange={setCode}
                    enterKeyHint="done"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    autoFocus
                  />
                )}
                {shown.length ? (
                  <>
                    <OauthButtons providers={shown} invite={carry} />
                    <p className="entry-promise">이메일·사진·전화번호는 받지 않아요.</p>
                  </>
                ) : (
                  <p className="entry-note" role="status">
                    {framed ? "jarvis 에서 블라썸을 다시 열어 주세요." : "들어오는 길을 준비하고 있어요. 잠시 뒤에 다시 와 주세요."}
                  </p>
                )}
                {!invited && shown.length > 0 && (
                  <button type="button" className="entry-link" aria-expanded={asking} onClick={() => setAsking((v) => !v)}>
                    <TicketIcon />
                    {asking ? "초대 코드 없이 들어가기" : "초대 코드로 들어가기"}
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
        <p className="entry-legal">
          <a href="/privacy">개인정보처리방침</a>
          <a href="/terms">이용약관</a>
        </p>
      </main>
    </div>
  );
}

/** 초대 코드(표 한 장) */
function TicketIcon() {
  return (
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
      <path d="M13 5v2" />
      <path d="M13 17v2" />
      <path d="M13 11v2" />
    </svg>
  );
}

function TextField({
  label,
  hint,
  error,
  inputRef,
  ...input
}: {
  label: string;
  hint?: string;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="entry-field">
      <label className="entry-label" htmlFor={id}>
        {label}
      </label>
      <input ref={inputRef} id={id} className="entry-input" aria-describedby={note ? `${id}-note` : undefined} aria-invalid={error ? true : undefined} {...input} />
      {note && (
        <p id={`${id}-note`} className={error ? "entry-error" : "entry-hint"} role={error ? "alert" : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * 초대 코드 칸. 여섯 글자를 다 적으면 어느 블라썸의 코드인지 찾아 칸 바로 아래 한 자리에 알린다: 적는 동안은 안내, 찾으면
 * 초대장 한 장, 없으면 오류(칸도 잘못된 것으로 표시). 그 자리는 aria-live 라 화면 낭독기도 바로 읽는다.
 */
function InviteCodeField({
  lookup,
  error,
  after,
  inputRef,
  fieldRef,
  onChange,
  ...input
}: {
  lookup: Lookup;
  /** 서버가 돌려준 오류(가입 칸에서 보낸 뒤) */
  error?: string;
  /** 찾은 초대장 끝에 붙일 다음 할 일 */
  after?: string;
  inputRef?: Ref<HTMLInputElement>;
  fieldRef?: Ref<HTMLDivElement>;
  onChange: (code: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  const id = useId();
  const bad = error ?? (lookup.at === "none" ? "이 코드로는 블라썸을 찾지 못했어요. 상대에게 다시 받아 주세요." : undefined);
  return (
    <div ref={fieldRef} className="entry-field">
      <label className="entry-label" htmlFor={id}>
        초대 코드
      </label>
      <input
        ref={inputRef}
        id={id}
        className="entry-input is-code"
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        maxLength={6}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-describedby={`${id}-note`}
        aria-invalid={bad ? true : undefined}
        {...input}
      />
      <div id={`${id}-note`} aria-live="polite">
        {bad ? (
          <p className="entry-error">{bad}</p>
        ) : lookup.at === "found" ? (
          <InviteSlip invite={lookup.invite}>{after}</InviteSlip>
        ) : (
          <p className="entry-hint">{lookup.at === "looking" ? "어느 블라썸의 코드인지 찾고 있어요." : "상대의 블라썸 설정이나 초대 카드에 있는 여섯 글자예요."}</p>
        )}
      </div>
    </div>
  );
}

/** 찾은 초대장: 어느 블라썸에 누가 불렀는지 한 장. 누를 것이 아니라서 등불색을 쓰지 않는다(DESIGN.md '색'). */
function InviteSlip({ invite, children }: { invite: Invite; children?: ReactNode }) {
  return (
    <div className="entry-slip">
      <TicketIcon />
      <p>
        <strong className="entry-slip-home">{invite.home}</strong>
        <span className="entry-slip-by">
          {invite.by ? `${invite.by}님이 불렀어요.` : "상대가 불렀어요."}
          {children && <> {children}</>}
        </span>
      </p>
    </div>
  );
}

/**
 * 다른 계정 로그인 단추들. 페이지를 통째로 그쪽 로그인 화면으로 옮긴다. 색과 표시는 두 회사의 단추 안내를 따른다:
 * 네이버는 초록 바탕에 흰 N, Google 은 흰 바탕(밤에는 크림색)에 네 색 G 와 가는 테두리.
 */
function OauthButtons({ providers, invite }: { providers: readonly Provider[]; invite: string }) {
  return (
    <div className="entry-oauths">
      {providers.map((p) => (
        <a key={p} className={`entry-oauth is-${p}`} href={oauthStart(p, invite)}>
          <ProviderMark provider={p} className="entry-oauth-mark" />
          {PROVIDER_TEXT[p].start}
        </a>
      ))}
    </div>
  );
}

/**
 * 네이버·Google 에서 처음 보는 계정이 돌아왔다: 새 블라썸을 만들거나, 초대 코드로 들어가거나, 이미 이어 둔 다른 계정으로 들어가
 * 그 사람에게 이 계정을 잇는다(start?keep=1). 이름 칸에는 그쪽의 별명·이름을 먼저 채운다.
 */
function OauthSignupForm({
  onDone,
  invited,
  provider,
  others,
  nickname,
  onLeave,
}: {
  onDone: (me: Me) => void;
  invited: string;
  provider: Provider;
  /** 이미 이어 둔 계정으로 들어가 잇는 길(켜져 있는 다른 공급자) */
  others: readonly Provider[];
  nickname: string;
  onLeave: () => void;
}) {
  const t = PROVIDER_TEXT[provider];
  const [how, setHow] = useState<"create" | "join" | "have">(invited ? "join" : "create");
  const [name, setName] = useState(nickname);
  const [homeName, setHomeName] = useState("");
  const [code, setCode] = useState(invited);
  const invite = useInvite(how === "join" ? code : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at?: "homeName" | "invite" | "name"; text: string } | null>(null);
  const refs = useRef<Partial<Record<"homeName" | "invite" | "name", HTMLInputElement | null>>>({});
  const title = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const r = await post<{ me: Me }>("/auth/pending/signup", { name, mode: how, homeName, invite: code });
      history.replaceState(null, "", `/h/${r.me.home}`);
      onDone(r.me);
    } catch (err) {
      setBusy(false);
      const at = err instanceof ApiError && err.code === "bad_invite" ? "invite" : undefined;
      setError({ at, text: err instanceof ApiError ? err.message : "가입하지 못했어요. 다시 해 주세요." });
      if (at) refs.current[at]?.focus();
    }
  }

  const bind = (f: "homeName" | "invite" | "name") => ({
    error: error?.at === f ? error.text : undefined,
    inputRef: (el: HTMLInputElement | null) => {
      refs.current[f] = el;
    },
  });

  return (
    <section aria-labelledby={title}>
      <div className="entry-oauth-head">
        <span className={`entry-oauth-badge is-${provider}`} aria-hidden="true">
          <ProviderMark provider={provider} className="entry-oauth-mark" />
        </span>
        <div className="min-w-0">
          <h2 id={title} className="entry-card-title">
            {HI[provider]}
          </h2>
          <p className="entry-hint">블라썸에 처음 온 계정이에요. 다음부터는 {t.by} 바로 들어와요.</p>
        </div>
      </div>
      {how === "have" ? (
        <div>
          <p className="entry-hint entry-have-note">쓰던 계정으로 들어가면 거기에 이 {t.name} 계정을 이어요. 다음부터는 둘 다로 들어와요.</p>
          <div className="entry-oauths entry-have-others">
            {others.map((o) => (
              <a key={o} className={`entry-oauth is-${o}`} href={oauthStart(o, "", true)}>
                <ProviderMark provider={o} className="entry-oauth-mark" />
                {PROVIDER_TEXT[o].by} 들어가서 잇기
              </a>
            ))}
          </div>
          <button type="button" className="entry-link" onClick={() => setHow("create")}>
            새로 시작할래요
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="entry-form">
          <fieldset className="entry-how">
            <legend className="entry-label">어떻게 시작할까요</legend>
            <div className="entry-choices">
              {(
                [
                  ["create", "새 블라썸 만들기", "내가 먼저 만들고 상대를 불러요"],
                  ["join", "초대받았어요", "상대가 먼저 만들었으면 코드로 들어가요"],
                ] as const
              ).map(([v, label, sub]) => (
                <label key={v} className="entry-choice">
                  <input type="radio" name="oauth-how" value={v} checked={how === v} onChange={() => setHow(v)} className="sr-only" />
                  <span className="entry-choice-title">{label}</span>
                  <span className="entry-choice-sub">{sub}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {how === "create" ? (
            <TextField key="homeName" label="블라썸 이름" hint="이웃에게 보이는 이름이에요. 나중에 바꿀 수 있어요." value={homeName} onChange={(e) => setHomeName(e.target.value)} maxLength={16} placeholder="햇살 드는 방" required {...bind("homeName")} />
          ) : (
            <InviteCodeField key="invite" lookup={invite} after="들어가면 그 블라썸에 함께 살아요." value={code} onChange={setCode} required {...bind("invite")} />
          )}
          <TextField label="내 이름" hint="블라썸에서 불릴 이름이에요." value={name} onChange={(e) => setName(e.target.value)} maxLength={10} autoComplete="nickname" required {...bind("name")} />
          {error && !error.at && (
            <p className="entry-error" role="alert">
              {error.text}
            </p>
          )}
          <button className="entry-go" disabled={busy}>
            {busy ? (how === "create" ? "블라썸을 만드는 중" : "들어가는 중") : how === "create" ? "블라썸 만들기" : "블라썸에 들어가기"}
          </button>
          {others.length > 0 && (
            <button type="button" className="entry-link" onClick={() => setHow("have")}>
              {others.length === 1 ? `${PROVIDER_TEXT[others[0]].by} 쓰던 블라썸이 있어요` : "다른 계정으로 쓰던 블라썸이 있어요"}
            </button>
          )}
        </form>
      )}
      <button type="button" className="entry-link is-quiet" onClick={onLeave}>
        처음 화면으로 돌아가기
      </button>
    </section>
  );
}
