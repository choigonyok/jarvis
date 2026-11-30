// 현관(로그인·가입). jarvis 밖에서 둥지를 여는 사람이 처음 보는 화면이라 콘솔의 옷이 아니라 둥지의 것을 입는다:
// 방의 모서리와 맞이하는 둘(entry-scene.tsx), 그 아래 카드 한 장. 색과 모양은 styles.css 의 '현관'.

import { useEffect, useId, useRef, useState, type FocusEvent, type FormEvent, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type Ref } from "react";
import type { Me } from "../../shared/api";
import { isProvider, PROVIDER_TEXT, type Provider } from "../../shared/oauth";
import { ApiError, del, get, hashPassword, post } from "../lib/api";
import { takeOauthMark } from "../lib/oauth";
import { loadSoftFont } from "../lib/softfont";
import { setBar } from "../lib/theme";
import { ProviderMark } from "../ui/oauth-marks";
import { EntryScene, loadEntryArt, type Mood } from "./entry-scene";

/** 둥근 글자(lib/softfont)로 쓰는 말. 여기 적힌 글자만 담은 글꼴 조각을 받으니, 둥근 글자로 보일 말은 모두 여기에 둔다. */
const SOFT = {
  mark: "블라썸",
  login: "들어가기",
  signup: "처음이에요",
  enter: "둥지로 들어가기",
  checking: "확인하는 중",
  create: "새 둥지 만들기",
  join: "초대받았어요",
  build: "둥지 만들기",
  building: "둥지를 짓는 중",
  joinGo: "둥지에 들어가기",
  joining: "들어가는 중",
  naverHi: "네이버로 확인했어요",
  googleHi: "Google 계정으로 확인했어요",
  naverLink: "들어가서 네이버 잇기",
  googleLink: "들어가서 Google 잇기",
} as const;

/** 처음 보는 계정이 돌아왔을 때 카드의 제목, 쓰던 아이디에 잇는 단추 */
const HI: Record<Provider, string> = { naver: SOFT.naverHi, google: SOFT.googleHi };
const LINK_GO: Record<Provider, string> = { naver: SOFT.naverLink, google: SOFT.googleLink };

/** 네이버·Google 에 다녀온 뒤 서버가 주소에 붙여 보내는 까닭(worker/oauth.ts 의 back). cancel 은 말없이 돌아온다. */
function noteOf(why: string, via: Provider | null) {
  if (!via) return "";
  const t = PROVIDER_TEXT[via];
  const notes: Record<string, string> = {
    off: `${t.by} 들어오기는 아직 준비 중이에요.`,
    expired: `${t.name}에 다녀오는 사이 시간이 지났어요. 한 번 더 눌러 주세요.`,
    fail: `${t.name}에서 확인하지 못했어요. 잠시 뒤에 다시 해 주세요.`,
    taken: `이 ${t.name} 계정은 이미 다른 블라썸 계정에 이어져 있어요.`,
    nobody: `이 ${t.name} 계정으로 들어오는 블라썸 계정이 없어요. 다른 방법으로 들어가 주세요.`,
  };
  return notes[why] ?? "";
}

/** 로그인을 시작하는 주소: 들어간 뒤 볼 이웃 둥지와 초대 코드를 들고 간다. */
function oauthStart(p: Provider, invite: string, keep = false) {
  const q = new URLSearchParams();
  if (keep) q.set("keep", "1");
  if (location.pathname.startsWith("/h/")) q.set("next", location.pathname);
  if (invite) q.set("invite", invite);
  return `/api/auth/${p}/start${q.size ? `?${q}` : ""}`;
}

/** 주소창의 색: 두 벽의 가운데 색(styles.css 의 --e-sky 와 --e-pink 사이) */
const BAR = { light: "#E6E3EE", dark: "#302E40" };

type Mode = "login" | "signup";
const MODES: readonly (readonly [Mode, string])[] = [
  ["login", SOFT.login],
  ["signup", SOFT.signup],
];

interface FormProps {
  onDone: (me: Me) => void;
  /** 확인하는 동안(둘이 통통 뛴다) */
  onBusy: (busy: boolean) => void;
  /** 들어가지 못했다(둘이 고개를 젓는다) */
  onOops: () => void;
}

export function AuthPage({ onDone, providers = [] }: { onDone: (me: Me) => void; /** 단추를 세울 다른 계정 로그인(켜져 있는 것) */ providers?: readonly Provider[] }) {
  const invited = new URLSearchParams(location.search).get("invite") ?? "";
  const [mark] = useState(takeOauthMark);
  const [mode, setMode] = useState<Mode>(invited || location.pathname === "/signup" ? "signup" : "login");
  /** 네이버·Google 에서 방금 확인한 처음 보는 계정(별명). undefined 면 묻는 중. */
  const [pending, setPending] = useState<{ provider: Provider; nickname: string } | null | undefined>(mark.why === "new" ? undefined : null);
  const [note, setNote] = useState(noteOf(mark.why, mark.via));
  const [ready, setReady] = useState(false);
  /** 비밀번호 칸에 커서가 있다(둘이 뒤돌아 벽을 본다) */
  const [secret, setSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [oops, setOops] = useState(0);
  const tabs = useId();

  // 둥근 글자와 둘의 그림을 받으면 그림이 들어선다. 느린 망에서는 기다리다 그만두고 있는 대로 보인다.
  useEffect(() => {
    let on = true;
    const got = Promise.all([loadSoftFont(Object.values(SOFT).join("")), loadEntryArt()]);
    void Promise.race([got, new Promise((done) => setTimeout(done, 1200))]).then(() => on && setReady(true));
    return () => {
      on = false;
    };
  }, []);

  // 화면 밖(끝까지 당겼을 때, 주소창)도 현관의 색으로
  useEffect(() => {
    document.documentElement.dataset.entry = "";
    setBar(BAR);
    return () => {
      delete document.documentElement.dataset.entry;
      setBar(null);
    };
  }, []);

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

  const watch = (e: FocusEvent<HTMLElement>) => setSecret(e.type === "focus" && Boolean((e.target as HTMLElement).closest("[data-secret]")));

  function pick(m: Mode) {
    setMode(m);
    // 현관의 두 주소 사이에서만 주소를 맞춘다: 이웃 둥지의 주소(/h/…)로 온 사람은 들어간 뒤 그 둥지를 봐야 한다.
    if (location.pathname === "/" || location.pathname === "/signup") history.replaceState(history.state, "", (m === "signup" ? "/signup" : "/") + location.search);
  }

  function onTabsKey(e: KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next: Mode = e.key === "Home" ? "login" : e.key === "End" ? "signup" : mode === "login" ? "signup" : "login";
    pick(next);
    document.getElementById(`${tabs}-${next}`)?.focus();
  }

  const mood: Mood = busy ? "busy" : secret ? "away" : "idle";
  const form: FormProps = { onDone, onBusy: setBusy, onOops: () => setOops((n) => n + 1) };
  // 프레임(jarvis 안) 속에서는 네이버·Google 화면이 뜨지 않는다. jarvis 사람은 둥지 설정에서 새 창으로 잇는다.
  const shown = window.top === window.self ? providers : [];
  const oauthButtons = shown.length ? <OauthButtons providers={shown} signup={mode === "signup"} invite={invited} /> : null;

  function leavePending() {
    void del("/auth/pending").catch(() => undefined);
    setPending(null);
  }

  return (
    <div className="entry" onFocus={watch} onBlur={watch}>
      <EntryScene mood={mood} oops={oops} ready={ready} />
      <main className="entry-main">
        <h1 className="sr-only">{SOFT.mark}</h1>
        <div className="entry-card" aria-busy={pending === undefined || undefined}>
          {pending === undefined ? (
            <div className="entry-wait" />
          ) : pending ? (
            <OauthSignupForm {...form} invited={invited} provider={pending.provider} others={shown.filter((p) => p !== pending.provider)} nickname={pending.nickname} onLeave={leavePending} />
          ) : (
            <>
              <div className="entry-tabs" role="tablist" aria-label="들어가기 또는 처음 시작하기" onKeyDown={onTabsKey}>
                {MODES.map(([m, label]) => (
                  <button key={m} type="button" role="tab" id={`${tabs}-${m}`} aria-selected={mode === m} aria-controls={`${tabs}-panel`} tabIndex={mode === m ? 0 : -1} className="entry-tab" onClick={() => pick(m)}>
                    {label}
                  </button>
                ))}
              </div>
              {note && (
                <p className="entry-note" role="alert">
                  {note}
                </p>
              )}
              <div role="tabpanel" id={`${tabs}-panel`} aria-labelledby={`${tabs}-${mode}`}>
                {mode === "login" ? <LoginForm {...form} extra={oauthButtons} /> : <SignupForm {...form} invited={invited} extra={oauthButtons} />}
              </div>
            </>
          )}
        </div>
        <p className="entry-foot">둘이 꾸미고 돌보는 작은 방이에요. 같이 일기를 쓰고, 이웃 커플의 방에 놀러 가요.</p>
        <p className="entry-legal">
          <a href="/privacy">개인정보처리방침</a>
          <a href="/terms">이용약관</a>
        </p>
      </main>
    </div>
  );
}

function TextField({
  label,
  hint,
  error,
  inputRef,
  peek,
  ...input
}: {
  label: string;
  hint?: string;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
  /** 비밀번호 칸: 적은 것을 보이게 하는 단추 */
  peek?: { shown: boolean; toggle: () => void };
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="entry-field">
      <label className="entry-label" htmlFor={id}>
        {label}
      </label>
      <div className="entry-control" data-secret={peek ? "" : undefined}>
        <input
          ref={inputRef}
          id={id}
          className="entry-input"
          aria-describedby={note ? `${id}-note` : undefined}
          aria-invalid={error ? true : undefined}
          {...input}
          {...(peek ? { type: peek.shown ? "text" : "password", autoCapitalize: "none", autoCorrect: "off", spellCheck: false } : null)}
        />
        {peek && (
          <button
            type="button"
            className="entry-peek"
            // 눌러도 커서는 적는 칸에 그대로 둔다(누름이 커서를 가져가지 않게): 이어서 적을 수 있고, 폰의 키보드도 내려가지 않는다.
            onMouseDown={(e) => e.preventDefault()}
            onClick={peek.toggle}
            aria-label={peek.shown ? "비밀번호 숨기기" : "비밀번호 보기"}
          >
            {peek.shown ? "숨기기" : "보기"}
          </button>
        )}
      </div>
      {note && (
        <p id={`${id}-note`} className={error ? "entry-error" : "entry-hint"} role={error ? "alert" : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * 다른 계정 로그인 단추들. 페이지를 통째로 그쪽 로그인 화면으로 옮긴다. 색과 표시는 두 회사의 단추 안내를 따른다:
 * 네이버는 초록 바탕에 흰 N, Google 은 흰 바탕(밤에는 짙은 바탕)에 네 색 G 와 가는 테두리.
 */
function OauthButtons({ providers, signup, invite }: { providers: readonly Provider[]; signup: boolean; invite: string }) {
  return (
    <>
      <p className="entry-or" aria-hidden="true">
        또는
      </p>
      <div className="entry-oauths">
        {providers.map((p) => (
          <a key={p} className={`entry-oauth is-${p}`} href={oauthStart(p, invite)}>
            <ProviderMark provider={p} className="entry-oauth-mark" />
            {signup ? PROVIDER_TEXT[p].start : PROVIDER_TEXT[p].login}
          </a>
        ))}
      </div>
    </>
  );
}

function LoginForm({ onDone, onBusy, onOops, extra, link }: FormProps & { extra?: ReactNode; /** 들어가면서 방금 확인한 이 공급자의 계정을 잇는다 */ link?: Provider }) {
  const [login, setLogin] = useState("");
  const [pw, setPw] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pwRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      const id = login.trim().toLowerCase();
      const r = await post<{ me: Me }>("/auth/login", { login: id, pw: await hashPassword(id, pw), ...(link ? { link: true } : null) });
      onDone(r.me);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "들어가지 못했어요. 다시 해 주세요.");
      setBusy(false);
      onBusy(false);
      onOops();
      pwRef.current?.focus();
      pwRef.current?.select();
    }
  }

  return (
    <form onSubmit={submit} className="entry-form">
      <TextField label="아이디" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" required />
      <TextField
        label="비밀번호"
        inputRef={pwRef}
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        autoComplete="current-password"
        enterKeyHint="go"
        peek={{ shown, toggle: () => setShown((s) => !s) }}
        error={error || undefined}
        required
      />
      <button className="entry-go" disabled={busy}>
        {busy ? SOFT.checking : link ? LINK_GO[link] : SOFT.enter}
      </button>
      {extra}
    </form>
  );
}

type SignupField = "homeName" | "invite" | "name" | "login" | "pw" | "pw2";

function SignupForm({ onDone, onBusy, onOops, invited, extra }: FormProps & { invited: string; extra?: ReactNode }) {
  const [how, setHow] = useState<"create" | "join">(invited ? "join" : "create");
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [shown, setShown] = useState(false);
  const [homeName, setHomeName] = useState("");
  const [code, setCode] = useState(invited);
  const [busy, setBusy] = useState(false);
  /** 틀린 칸과 그 까닭. 칸을 짚을 수 없으면 at 이 없다(단추 위에 적는다). */
  const [error, setError] = useState<{ at?: SignupField; text: string } | null>(null);
  const refs = useRef<Partial<Record<SignupField, HTMLInputElement | null>>>({});

  function refuse(text: string, at?: SignupField) {
    setError({ at, text });
    onOops();
    if (at) refs.current[at]?.focus();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (pw.length < 8) return refuse("비밀번호는 8자 이상으로 정해 주세요.", "pw");
    if (pw !== pw2) return refuse("두 비밀번호가 달라요.", "pw2");
    setBusy(true);
    onBusy(true);
    try {
      const id = login.trim().toLowerCase();
      const r = await post<{ me: Me }>("/auth/signup", {
        login: id,
        name,
        pw: await hashPassword(id, pw),
        mode: how,
        homeName,
        invite: code,
      });
      history.replaceState(null, "", `/h/${r.me.home}`);
      onDone(r.me);
    } catch (err) {
      setBusy(false);
      onBusy(false);
      const code = err instanceof ApiError ? err.code : "";
      refuse(err instanceof ApiError ? err.message : "가입하지 못했어요. 다시 해 주세요.", code === "login_taken" || code === "bad_login" ? "login" : code === "bad_invite" ? "invite" : undefined);
    }
  }

  /** 그 칸의 오류 문장과, 틀렸을 때 커서를 보낼 자리 */
  const bind = (f: SignupField) => ({
    error: error?.at === f ? error.text : undefined,
    inputRef: (el: HTMLInputElement | null) => {
      refs.current[f] = el;
    },
  });
  const peek = { shown, toggle: () => setShown((s) => !s) };

  return (
    <form onSubmit={submit} className="entry-form">
      <fieldset className="entry-how">
        <legend className="entry-label">어떻게 시작할까요</legend>
        <div className="entry-choices">
          {(
            [
              ["create", SOFT.create, "내가 먼저 만들고 상대를 불러요"],
              ["join", SOFT.join, "상대가 준 코드로 들어가요"],
            ] as const
          ).map(([v, title, sub]) => (
            <label key={v} className="entry-choice">
              <input type="radio" name="how" value={v} checked={how === v} onChange={() => setHow(v)} className="sr-only" />
              <span className="entry-choice-title">{title}</span>
              <span className="entry-choice-sub">{sub}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {how === "create" ? (
        <TextField key="homeName" label="둥지 이름" hint="이웃에게 보이는 이름이에요. 나중에 바꿀 수 있어요." value={homeName} onChange={(e) => setHomeName(e.target.value)} maxLength={16} placeholder="햇살 드는 둥지" required {...bind("homeName")} />
      ) : (
        <TextField
          key="invite"
          label="초대 코드"
          hint="상대의 둥지 설정에 있는 여섯 글자예요."
          className="entry-input is-code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={6}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          required
          {...bind("invite")}
        />
      )}
      <TextField label="내 이름" hint="둥지에서 불릴 이름이에요." value={name} onChange={(e) => setName(e.target.value)} maxLength={10} autoComplete="nickname" required {...bind("name")} />
      <TextField
        label="아이디"
        hint="영어 소문자, 숫자, 밑줄(_)로 3~20자"
        value={login}
        onChange={(e) => setLogin(e.target.value)}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        pattern="[a-zA-Z0-9_]{3,20}"
        required
        {...bind("login")}
      />
      <TextField label="비밀번호" hint="8자 이상" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" peek={peek} required {...bind("pw")} />
      <TextField label="비밀번호 한 번 더" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" peek={peek} required {...bind("pw2")} />
      {error && !error.at && (
        <p className="entry-error" role="alert">
          {error.text}
        </p>
      )}
      <button className="entry-go" disabled={busy}>
        {busy ? (how === "create" ? SOFT.building : SOFT.joining) : how === "create" ? SOFT.build : SOFT.joinGo}
      </button>
      {extra}
    </form>
  );
}

/**
 * 네이버·Google 에서 처음 보는 계정이 돌아왔다: 새 둥지를 만들거나, 초대 코드로 들어가거나, 이미 있는 아이디로 들어가 그 계정을 잇는다.
 * 아이디·비밀번호는 묻지 않는다(그 계정으로 들어온다). 이름 칸에는 그쪽의 별명·이름을 먼저 채운다.
 */
function OauthSignupForm({
  onDone,
  onBusy,
  onOops,
  invited,
  provider,
  others,
  nickname,
  onLeave,
}: FormProps & { invited: string; provider: Provider; /** 이미 이어 둔 계정으로 들어가 잇는 길(켜져 있는 다른 공급자) */ others: readonly Provider[]; nickname: string; onLeave: () => void }) {
  const t = PROVIDER_TEXT[provider];
  const [how, setHow] = useState<"create" | "join" | "have">(invited ? "join" : "create");
  const [name, setName] = useState(nickname);
  const [homeName, setHomeName] = useState("");
  const [code, setCode] = useState(invited);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at?: "homeName" | "invite" | "name"; text: string } | null>(null);
  const refs = useRef<Partial<Record<"homeName" | "invite" | "name", HTMLInputElement | null>>>({});
  const title = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    onBusy(true);
    try {
      const r = await post<{ me: Me }>("/auth/pending/signup", { name, mode: how, homeName, invite: code });
      history.replaceState(null, "", `/h/${r.me.home}`);
      onDone(r.me);
    } catch (err) {
      setBusy(false);
      onBusy(false);
      const at = err instanceof ApiError && err.code === "bad_invite" ? "invite" : undefined;
      setError({ at, text: err instanceof ApiError ? err.message : "가입하지 못했어요. 다시 해 주세요." });
      onOops();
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
          <h2 id={title} className="entry-oauth-title">
            {HI[provider]}
          </h2>
          <p className="entry-hint">둥지를 어떻게 시작할까요? 다음부터는 {t.by} 바로 들어와요.</p>
        </div>
      </div>
      {how === "have" ? (
        <div>
          <p className="entry-hint entry-have-note">쓰던 아이디로 들어가면 그 계정에 이 {t.name} 계정을 이어요.</p>
          <LoginForm onDone={onDone} onBusy={onBusy} onOops={onOops} link={provider} />
          {others.length > 0 && (
            <div className="entry-oauths entry-have-others">
              {others.map((o) => (
                <a key={o} className={`entry-oauth is-${o}`} href={oauthStart(o, "", true)}>
                  <ProviderMark provider={o} className="entry-oauth-mark" />
                  {PROVIDER_TEXT[o].by} 들어가서 잇기
                </a>
              ))}
            </div>
          )}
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
                  ["create", SOFT.create, "내가 먼저 만들고 상대를 불러요"],
                  ["join", SOFT.join, "상대가 준 코드로 들어가요"],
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
            <TextField key="homeName" label="둥지 이름" hint="이웃에게 보이는 이름이에요. 나중에 바꿀 수 있어요." value={homeName} onChange={(e) => setHomeName(e.target.value)} maxLength={16} placeholder="햇살 드는 둥지" required {...bind("homeName")} />
          ) : (
            <TextField
              key="invite"
              label="초대 코드"
              hint="상대의 둥지 설정에 있는 여섯 글자예요."
              className="entry-input is-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={6}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              required
              {...bind("invite")}
            />
          )}
          <TextField label="내 이름" hint="둥지에서 불릴 이름이에요." value={name} onChange={(e) => setName(e.target.value)} maxLength={10} autoComplete="nickname" required {...bind("name")} />
          {error && !error.at && (
            <p className="entry-error" role="alert">
              {error.text}
            </p>
          )}
          <button className="entry-go" disabled={busy}>
            {busy ? (how === "create" ? SOFT.building : SOFT.joining) : how === "create" ? SOFT.build : SOFT.joinGo}
          </button>
          <button type="button" className="entry-link" onClick={() => setHow("have")}>
            이미 계정이 있어요
          </button>
        </form>
      )}
      <button type="button" className="entry-link is-quiet" onClick={onLeave}>
        {t.name} 말고 다른 방법으로
      </button>
    </section>
  );
}
