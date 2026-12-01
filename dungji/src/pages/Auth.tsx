// 현관(들어가기·가입). jarvis 밖에서 둥지를 여는 사람이 처음 보는 화면이라 콘솔의 옷이 아니라 둥지의 것을 입는다:
// 방의 모서리와 맞이하는 둘(entry-scene.tsx), 그 아래 카드 한 장. 색과 모양은 styles.css 의 '현관'.
// 블라썸에는 아이디·비밀번호가 없다: 네이버나 Google 계정으로 들어오고(worker/oauth.ts), 처음 보는 계정이면 카드가
// 둥지를 어떻게 시작할지 묻는다.

import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type Ref } from "react";
import type { Me } from "../../shared/api";
import { isProvider, PROVIDER_TEXT, type Provider } from "../../shared/oauth";
import { ApiError, del, get, post } from "../lib/api";
import { particleRo } from "../lib/josa";
import { takeOauthMark } from "../lib/oauth";
import { loadSoftFont } from "../lib/softfont";
import { setBar } from "../lib/theme";
import { ProviderMark } from "../ui/oauth-marks";
import { EntryScene, loadEntryArt, type Mood } from "./entry-scene";

/** 둥근 글자(lib/softfont)로 쓰는 말. 여기 적힌 글자만 담은 글꼴 조각을 받으니, 둥근 글자로 보일 말은 모두 여기에 둔다. */
const SOFT = {
  mark: "블라썸",
  enter: "블라썸으로 들어가기",
  hello: "반가워요",
  create: "새 블라썸 만들기",
  join: "초대받았어요",
  build: "블라썸 만들기",
  building: "블라썸을 만드는 중",
  joinGo: "블라썸에 들어가기",
  joining: "들어가는 중",
  naverHi: "네이버로 확인했어요",
  googleHi: "Google 계정으로 확인했어요",
} as const;

/** 처음 보는 계정이 돌아왔을 때 카드의 제목 */
const HI: Record<Provider, string> = { naver: SOFT.naverHi, google: SOFT.googleHi };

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

/** 초대 코드가 어느 블라썸의 것인지(worker 의 GET /invite/:code). undefined 는 아직 모름, null 은 없는 코드. */
function useInvite(code: string) {
  const [info, setInfo] = useState<{ home: string; by: string | null } | null | undefined>(undefined);
  useEffect(() => {
    const c = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(c)) return setInfo(undefined);
    let on = true;
    get<{ invite: { home: string; by: string | null } }>(`/invite/${c}`).then(
      (r) => on && setInfo(r.invite),
      () => on && setInfo(null),
    );
    return () => {
      on = false;
    };
  }, [code]);
  return info;
}

/** "구름님이 ‘봄날의 방’으로 불렀어요" */
const calledBy = (i: { home: string; by: string | null }) => `${i.by ? `${i.by}님이` : "상대가"} ‘${i.home}’${particleRo(i.home)} 불렀어요.`;

/** 주소창의 색: 두 벽의 가운데 색(styles.css 의 --e-sky 와 --e-pink 사이) */
const BAR = { light: "#E6E3EE", dark: "#302E40" };

interface FormProps {
  onDone: (me: Me) => void;
  /** 확인하는 동안(둘이 통통 뛴다) */
  onBusy: (busy: boolean) => void;
  /** 들어가지 못했다(둘이 고개를 젓는다) */
  onOops: () => void;
}

export function AuthPage({ onDone, providers = [] }: { onDone: (me: Me) => void; /** 단추를 세울 다른 계정 로그인(켜져 있는 것) */ providers?: readonly Provider[] }) {
  const invited = new URLSearchParams(location.search).get("invite") ?? "";
  /** 초대 링크나 가입 주소로 왔다: 단추가 '시작하기'라고 말한다 */
  const fresh = Boolean(invited) || location.pathname === "/signup";
  const [mark] = useState(takeOauthMark);
  /** 네이버·Google 에서 방금 확인한 처음 보는 계정(별명). undefined 면 묻는 중. */
  const [pending, setPending] = useState<{ provider: Provider; nickname: string } | null | undefined>(mark.why === "new" ? undefined : null);
  const [note, setNote] = useState(noteOf(mark.why, mark.via));
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [oops, setOops] = useState(0);
  const title = useId();
  const invite = useInvite(invited);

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

  const mood: Mood = busy ? "busy" : "idle";
  const form: FormProps = { onDone, onBusy: setBusy, onOops: () => setOops((n) => n + 1) };
  // 프레임(jarvis 안) 속에서는 네이버·Google 화면이 뜨지 않는다. jarvis 사람은 jarvis 에서 둥지를 다시 열면 입장권으로 들어온다.
  const framed = window.top !== window.self;
  const shown = framed ? [] : providers;

  function leavePending() {
    void del("/auth/pending").catch(() => undefined);
    setPending(null);
  }

  return (
    <div className="entry">
      <EntryScene mood={mood} oops={oops} ready={ready} />
      <main className="entry-main">
        <h1 className="sr-only">{SOFT.mark}</h1>
        <div className="entry-card" aria-busy={pending === undefined || undefined}>
          {pending === undefined ? (
            <div className="entry-wait" />
          ) : pending ? (
            <OauthSignupForm {...form} invited={invited} provider={pending.provider} others={shown.filter((p) => p !== pending.provider)} nickname={pending.nickname} onLeave={leavePending} />
          ) : (
            <section className="entry-start" aria-labelledby={title}>
              <h2 id={title} className="entry-title">
                {invited ? SOFT.join : fresh ? SOFT.hello : SOFT.enter}
              </h2>
              <p className="entry-hint">
                {invited
                  ? invite
                    ? `${calledBy(invite)} 네이버나 Google 계정으로 들어오면 함께 살아요.`
                    : invite === null
                      ? "이 초대 링크로는 블라썸을 찾지 못했어요. 상대에게 새 링크를 받아 주세요."
                      : "네이버나 Google 계정으로 들어오면 초대한 블라썸에 함께 살아요."
                  : "네이버나 Google 계정으로 들어와요. 처음이면 들어온 뒤 블라썸을 만들어요."}
              </p>
              {note && (
                <p className="entry-note" role="alert">
                  {note}
                </p>
              )}
              {shown.length ? (
                <OauthButtons providers={shown} fresh={fresh} invite={invited} />
              ) : (
                <p className="entry-note" role="status">
                  {framed ? "jarvis 에서 블라썸을 다시 열어 주세요." : "들어오는 길을 준비하고 있어요. 잠시 뒤에 다시 와 주세요."}
                </p>
              )}
            </section>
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
 * 다른 계정 로그인 단추들. 페이지를 통째로 그쪽 로그인 화면으로 옮긴다. 색과 표시는 두 회사의 단추 안내를 따른다:
 * 네이버는 초록 바탕에 흰 N, Google 은 흰 바탕(밤에는 짙은 바탕)에 네 색 G 와 가는 테두리.
 */
function OauthButtons({ providers, fresh, invite }: { providers: readonly Provider[]; fresh: boolean; invite: string }) {
  return (
    <div className="entry-oauths">
      {providers.map((p) => (
        <a key={p} className={`entry-oauth is-${p}`} href={oauthStart(p, invite)}>
          <ProviderMark provider={p} className="entry-oauth-mark" />
          {fresh ? PROVIDER_TEXT[p].start : PROVIDER_TEXT[p].login}
        </a>
      ))}
    </div>
  );
}

/**
 * 네이버·Google 에서 처음 보는 계정이 돌아왔다: 새 둥지를 만들거나, 초대 코드로 들어가거나, 이미 이어 둔 다른 계정으로 들어가
 * 그 사람에게 이 계정을 잇는다(start?keep=1). 이름 칸에는 그쪽의 별명·이름을 먼저 채운다.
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
          <h2 id={title} className="entry-title">
            {HI[provider]}
          </h2>
          <p className="entry-hint">블라썸을 어떻게 시작할까요? 다음부터는 {t.by} 바로 들어와요.</p>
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
            <TextField key="homeName" label="블라썸 이름" hint="이웃에게 보이는 이름이에요. 나중에 바꿀 수 있어요." value={homeName} onChange={(e) => setHomeName(e.target.value)} maxLength={16} placeholder="햇살 드는 방" required {...bind("homeName")} />
          ) : (
            <TextField
              key="invite"
              label="초대 코드"
              hint={invite ? `${calledBy(invite)} 그 블라썸에 함께 살아요.` : invite === null ? "이 코드로는 블라썸을 찾지 못했어요. 상대에게 다시 받아 주세요." : "상대의 블라썸 설정이나 초대 카드에 있는 여섯 글자예요."}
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
          <TextField label="내 이름" hint="블라썸에서 불릴 이름이에요." value={name} onChange={(e) => setName(e.target.value)} maxLength={10} autoComplete="nickname" required {...bind("name")} />
          {error && !error.at && (
            <p className="entry-error" role="alert">
              {error.text}
            </p>
          )}
          <button className="entry-go" disabled={busy}>
            {busy ? (how === "create" ? SOFT.building : SOFT.joining) : how === "create" ? SOFT.build : SOFT.joinGo}
          </button>
          {others.length > 0 && (
            <button type="button" className="entry-link" onClick={() => setHow("have")}>
              이미 계정이 있어요
            </button>
          )}
        </form>
      )}
      <button type="button" className="entry-link is-quiet" onClick={onLeave}>
        {t.name} 말고 다른 방법으로
      </button>
    </section>
  );
}
