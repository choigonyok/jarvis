// 현관(들어가기·가입). jarvis 밖에서 블라썸을 여는 사람이 처음 보는 화면: 로고, 해 질 녘의 해와 방(entry-scene.tsx),
// 큰 제목 한 줄과 네이버·Google 단추. 패드부터는 해와 방을 크게 깔고, 글과 단추는 그림의 오른쪽 아래를 덮으며 뜬 카드에
// 든다(DESIGN.md '현관', styles.css 의 '현관').
// 블라썸에는 아이디·비밀번호가 없다: 네이버나 Google 계정으로 들어오고(worker/oauth.ts), 처음 보는 계정이면 판이
// 블라썸을 어떻게 시작할지 묻는다.

import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import type { Me } from "../../shared/api";
import { DEFAULT_MEALS, type MealTimes } from "../../shared/meals";
import { isProvider, PROVIDER_TEXT, type Provider } from "../../shared/oauth";
import { ApiError, del, get, post } from "../lib/api";
import { inAppBrowser, inAppName, kakaoOutside, type InApp } from "../lib/inapp";
import { CONFUSABLE, HANGUL, tidyCode } from "../lib/invite-code";
import { takeOauthMark } from "../lib/oauth";
import { useToast } from "../lib/toast";
import { Logo } from "../ui/logo";
import { ProviderMark } from "../ui/oauth-marks";
import { EntryScene } from "./entry-scene";
import { MealTimesField } from "./meals";

/** 처음 보는 계정이 돌아왔을 때 판의 제목 */
const HI: Record<Provider, string> = { naver: "네이버로 확인했어요", google: "Google 계정으로 확인했어요" };

/** 단추 위의 한 줄 알림. bad 면 잘못된 일(빨강 상자, 바로 읽힌다), 아니면 안내(옅은 상자). */
type Note = { text: string; bad: boolean } | null;

/** 네이버·Google 에 다녀온 뒤 서버가 주소에 붙여 보내는 까닭(worker/oauth.ts 의 back). cancel 은 말없이 돌아온다.
 *  준비 중(off)과 쓰던 블라썸 없음(nobody)은 잘못이 아니라 안내다. */
function noteOf(why: string, via: Provider | null): Note {
  if (!via) return null;
  const t = PROVIDER_TEXT[via];
  const notes: Record<string, Note> = {
    off: { text: `${t.by} 들어오기는 아직 준비 중이에요.`, bad: false },
    expired: { text: `${t.name}에 다녀오는 사이 시간이 지났어요. 한 번 더 눌러 주세요.`, bad: true },
    fail: { text: `${t.name}에서 확인하지 못했어요. 잠시 뒤에 다시 해 주세요.`, bad: true },
    taken: { text: `이 ${t.name} 계정은 이미 다른 블라썸 계정에 이어져 있어요.`, bad: true },
    nobody: { text: `이 ${t.name} 계정으로 쓰던 블라썸은 없어요. 처음이라면 아래 단추로 새로 시작해 주세요.`, bad: false },
  };
  return notes[why] ?? null;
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
/**
 * 초대 코드를 찾은 결과: 여섯 글자가 아니면 idle, 서버에 묻는 동안 looking, 있으면 found, 없는 코드면 none.
 * typo 는 코드에 들어가지 않는 글자(0·1·I·O)가 있어 묻지 않았다.
 * busy(한 인터넷 주소의 하루 조회 수를 넘었다)·offline(연결이 끊겼다)·down(서버 문제)은 코드 탓이 아니라서
 * 단추가 그 코드를 그대로 들고 갈 수 있다(가입할 때 서버가 다시 확인한다).
 */
type Lookup = { at: "idle" | "looking" | "none" | "typo" | "busy" | "offline" | "down" } | { at: "found"; invite: Invite };
/** 코드 탓이 아닌 실패 */
const UNSURE = new Set<Lookup["at"]>(["busy", "offline", "down"]);
/** 다시 물으면 풀릴 수 있는 실패(하루 한도는 그날 안에는 풀리지 않는다) */
const RETRYABLE = new Set<Lookup["at"]>(["offline", "down"]);

/** 한 번 들은 답(있다·없다)은 다시 묻지 않는다: 한 인터넷 주소의 하루 조회 수를 아낀다 */
const heard = new Map<string, Lookup>();

/**
 * 초대 코드가 어느 블라썸의 것인지(worker 의 GET /invite/:code). 지금 적힌 코드의 답만 쓰고, 연결이 끊겨 못 물었으면
 * 다시 이어질 때 저절로 다시 묻는다. 두 번째 값은 다시 묻기.
 */
function useInvite(code: string): [Lookup, () => void] {
  const c = codeOf(code);
  const ready = /^[A-Z0-9]{6}$/.test(c);
  const typo = ready && CONFUSABLE.test(c);
  const known = ready ? heard.get(c) : undefined;
  const [tries, setTries] = useState(0);
  const [got, setGot] = useState<{ code: string; tries: number; lookup: Lookup } | null>(null);
  useEffect(() => {
    if (!ready || typo || heard.has(c)) return;
    let on = true;
    get<{ invite: Invite }>(`/invite/${c}`).then(
      (r) => {
        const lookup: Lookup = { at: "found", invite: r.invite };
        heard.set(c, lookup);
        if (on) setGot({ code: c, tries, lookup });
      },
      (err) => {
        const status = err instanceof ApiError ? err.status : -1;
        const lookup: Lookup = { at: status === 404 ? "none" : status === 429 ? "busy" : status === 0 ? "offline" : "down" };
        if (lookup.at === "none") heard.set(c, lookup);
        if (on) setGot({ code: c, tries, lookup });
      },
    );
    return () => {
      on = false;
    };
  }, [c, ready, typo, tries]);
  const lookup: Lookup = !ready ? { at: "idle" } : typo ? { at: "typo" } : (known ?? (got?.code === c && got.tries === tries ? got.lookup : { at: "looking" }));
  useEffect(() => {
    if (lookup.at !== "offline") return;
    const again = () => setTries((n) => n + 1);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [lookup.at]);
  return [lookup, () => setTries((n) => n + 1)];
}

/** 코드 탓이 아닌 까닭으로 확인하지 못했을 때의 한 줄(무엇을: 코드를·초대를) */
function unsureText(at: Lookup["at"], what: "코드" | "초대") {
  if (at === "offline") return "인터넷에 연결되지 않았어요. 연결되면 다시 확인해요.";
  if (at === "busy") return `오늘은 ${what}를 더 확인할 수 없어요. 이대로 들어오면 가입할 때 확인해요.`;
  return `잠깐 문제가 생겨 ${what}를 확인하지 못했어요. 이대로 들어오면 가입할 때 확인해요.`;
}

export function AuthPage({
  onDone,
  providers = [],
  failed = null,
  onRetry,
}: {
  onDone: (me: Me) => void;
  /** 단추를 세울 다른 계정 로그인(켜져 있는 것) */
  providers?: readonly Provider[];
  /** 첫 물음(/api/me)이 실패한 까닭: 연결 끊김·서버 문제. 그때는 단추를 세울 수 없어 그렇게 말하고 다시 시도하게 한다. */
  failed?: "offline" | "down" | null;
  onRetry?: () => void;
}) {
  const toast = useToast();
  // 프레임(jarvis 안) 속에서는 네이버·Google 화면이 뜨지 않는다. jarvis 사람은 jarvis 에서 블라썸을 다시 열면 입장권으로 들어온다.
  const framed = window.top !== window.self;
  /** 앱 안 브라우저(카카오톡 등). 그 안에서는 Google 이 로그인을 막고, 들어가도 로그인이 그 앱 안에만 남는다. */
  const [inApp] = useState<InApp | null>(() => (framed ? null : inAppBrowser(navigator.userAgent)));
  /** 초대 링크의 코드. 찾지 못한 링크는 코드 칸으로 넘겨 고쳐 적게 한다(broken). */
  const [linkCode] = useState(() => tidyCode(new URLSearchParams(location.search).get("invite") ?? ""));
  const [broken, setBroken] = useState(false);
  const invited = broken ? "" : linkCode;
  const [mark] = useState(takeOauthMark);
  /** 네이버·Google 에서 방금 확인한 처음 보는 계정(별명). undefined 면 묻는 중. */
  const [pending, setPending] = useState<{ provider: Provider; nickname: string } | null | undefined>(mark.why === "new" ? undefined : null);
  const [note, setNote] = useState<Note>(() => noteOf(mark.why, mark.via));
  /** 초대 코드 칸을 열었나(초대 링크로 온 사람은 이미 코드가 있다) */
  const [asking, setAsking] = useState(false);
  const [code, setCode] = useState("");
  const [lookup, retry] = useInvite(invited || (asking ? code : ""));
  const title = useId();
  const codeRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  /** 코드 칸을 사람이 열었다: 그때만 칸에 손을 준다(찾지 못한 링크로 저절로 열린 칸은 키보드를 띄우지 않는다) */
  const opened = useRef(false);
  const shown = framed ? [] : providers;
  /** 단추가 들고 갈 초대 코드: 링크의 코드, 아니면 적은 코드(찾는 중이거나 찾았거나, 코드 탓이 아닌 까닭으로 확인하지 못했을 때) */
  const carry = invited || (asking && (lookup.at === "looking" || lookup.at === "found" || UNSURE.has(lookup.at)) ? codeOf(code) : "");
  /** 찾지 못한 초대 링크의 코드를 고쳐 적는 중 */
  const fixing = broken && asking;
  /** 초대 코드를 적는 중: 폰에서는 그림을 줄이고 부제를 접어 칸과 단추를 위로 올린다 */
  const coding = asking && !invited && !pending;

  // 코드를 찾으면 손을 첫 단추로 옮긴다. 폰은 키보드가 내려가 초대장과 단추가 함께 보이고, 키보드로는 바로 들어간다.
  // 칸에 손이 있을 때만 옮긴다(이미 다른 곳을 누른 사람의 손은 뺏지 않는다).
  useEffect(() => {
    if (lookup.at !== "found" || document.activeElement !== codeRef.current) return;
    fieldRef.current?.parentElement?.querySelector<HTMLElement>(".entry-oauths a")?.focus();
  }, [lookup.at]);

  // 찾지 못한 초대 링크: 그 코드를 칸에 넣어 연다(고쳐 적거나 코드 없이 들어간다). 단추는 그 코드를 들고 가지 않는다.
  useEffect(() => {
    if (!linkCode || broken || (lookup.at !== "none" && lookup.at !== "typo")) return;
    setBroken(true);
    setCode(linkCode);
    setAsking(true);
  }, [linkCode, broken, lookup.at]);

  // 안드로이드 카카오톡: 처음 한 번 저절로 기본 브라우저로 넘긴다(그 탭에 돌아와 다시 열면 넘기지 않고 알림과 단추만).
  useEffect(() => {
    if (inApp?.app !== "kakaotalk" || !inApp.android) return;
    try {
      if (sessionStorage.getItem("dungji:outside")) return;
      sessionStorage.setItem("dungji:outside", "1");
    } catch {
      return;
    }
    location.href = kakaoOutside(location.href);
  }, [inApp]);

  /** 바깥 브라우저로: 안드로이드 카카오톡은 넘겨 주고, 그 밖에는 주소를 복사해 붙여 넣게 한다 */
  function openOutside() {
    if (inApp?.app === "kakaotalk" && inApp.android) {
      location.href = kakaoOutside(location.href);
      return;
    }
    const browser = inApp?.android ? "크롬 같은 브라우저" : "사파리";
    const copied = () => toast.show(`주소를 복사했어요. ${browser} 주소창에 붙여 넣어 열어 주세요.`);
    const manual = () => toast.show(`${browser}에서 이 주소를 열어 주세요: ${location.href}`);
    if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(copied, manual);
    else manual();
  }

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

  // 네이버·Google 에서 방금 확인한 계정을 묻는다. 연결이 끊겨 못 물었으면 시간이 지난 것이 아니라서, 다시 이어지면 이어서 묻는다.
  useEffect(() => {
    if (pending !== undefined) return;
    let on = true;
    get<{ provider: string; nickname: string }>("/auth/pending").then(
      (r) => on && setPending(isProvider(r.provider) ? { provider: r.provider, nickname: r.nickname } : null),
      (err) => {
        if (!on) return;
        setPending(null);
        if (err instanceof ApiError && err.code === "offline") {
          setNote({ text: "인터넷에 연결되지 않았어요. 연결되면 이어서 할게요.", bad: true });
          window.addEventListener(
            "online",
            () => {
              setNote(null);
              setPending(undefined);
            },
            { once: true },
          );
        } else setNote(noteOf("expired", mark.via));
      },
    );
    return () => {
      on = false;
    };
  }, [pending, mark.via]);

  function leavePending(why = "") {
    void del("/auth/pending").catch(() => undefined);
    setNote(why ? { text: why, bad: true } : null);
    setPending(null);
  }

  return (
    <div className={`entry${pending !== null ? " is-form" : ""}${coding ? " is-code" : ""}${pending === null && note ? " has-note" : ""}`}>
      <div className="entry-side">
        <Logo className="entry-brand" />
        <EntryScene />
      </div>
      <main className="entry-panel">
        <div className="entry-panel-main" aria-busy={pending === undefined || undefined}>
          {pending === undefined ? (
            // 네이버·Google 에서 돌아와 그쪽에서 확인한 계정을 묻는 동안(그림은 처음부터 가입 카드 크기로 줄여 둔다)
            <p className="entry-wait" role="status">
              {mark.via ? `${PROVIDER_TEXT[mark.via].name}에서 확인한 계정을 불러오고 있어요.` : "확인한 계정을 불러오고 있어요."}
            </p>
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
                {invited || (fixing && lookup.at === "found") ? (
                  "초대받았어요"
                ) : fixing ? (
                  "초대 링크가 맞지 않아요"
                ) : (
                  <>
                    해 질 무렵,
                    <br />
                    같이 돌아오는 방
                  </>
                )}
              </h1>
              {invited ? (
                // 초대 링크로 왔다: 찾으면 초대장 한 장(어느 블라썸에 누가 불렀는지), 답이 오면 화면 낭독기도 읽는다.
                // 코드 탓이 아닌 까닭으로 확인하지 못했으면 그대로 들어올 수 있다고 말하고 다시 확인할 길을 둔다.
                <div className="entry-invited" aria-live="polite">
                  {lookup.at === "found" ? (
                    <InviteSlip invite={lookup.invite}>네이버나 Google 계정으로 들어오면 함께 살아요.</InviteSlip>
                  ) : (
                    <p className="entry-sub">{UNSURE.has(lookup.at) ? unsureText(lookup.at, "초대") : "네이버나 Google 계정으로 들어오면 초대한 블라썸에 함께 살아요."}</p>
                  )}
                  {RETRYABLE.has(lookup.at) && (
                    <button type="button" className="entry-link" onClick={retry}>
                      다시 확인하기
                    </button>
                  )}
                </div>
              ) : fixing ? (
                // 이미 함께 사는 사람이 쓴 링크를 다시 열어도 여기로 온다(짝이 되면 코드가 지워진다): 그대로 들어오면 된다고도 말한다
                lookup.at !== "found" && <p className="entry-sub is-keep">코드를 고쳐 적거나, 상대에게 새 링크를 받아 주세요. 이미 함께 살고 있다면 아래 단추로 그대로 들어오면 돼요.</p>
              ) : location.pathname.startsWith("/h/") ? (
                // 블라썸 주소(이웃이 보낸 링크, 다른 기기에서 연 우리 블라썸)로 왔다: 들어오면 단추가 그 주소로 데려간다
                <p className="entry-sub">
                  이 블라썸을 보려면 먼저 들어와 주세요.
                  <br />
                  블라썸은 둘이 꾸미고 돌보는 작은 방이에요.
                </p>
              ) : (
                <p className="entry-sub">
                  둘이 꾸미고 돌보는 작은 방이에요.
                  <br />
                  일기를 함께 쓰고, 이웃 커플의 방에 놀러 가요.
                </p>
              )}
              <div className="entry-actions">
                {inApp && shown.length > 0 && <InAppNote inApp={inApp} onOpen={openOutside} />}
                {note && (
                  <p className={`entry-note${note.bad ? " is-bad" : ""}`} role={note.bad ? "alert" : "status"}>
                    {note.text}
                  </p>
                )}
                {coding && (
                  <InviteCodeField
                    fieldRef={fieldRef}
                    inputRef={codeRef}
                    lookup={lookup}
                    onRetry={retry}
                    after="아래 단추로 들어오면 함께 살아요."
                    value={code}
                    onChange={setCode}
                    enterKeyHint="done"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    autoFocus={opened.current}
                  />
                )}
                {shown.length ? (
                  <>
                    <OauthButtons providers={shown} invite={carry} blocked={inApp ? ["google"] : []} onBlocked={openOutside} />
                    <p className="entry-promise">이메일·사진·전화번호는 받지 않아요.</p>
                  </>
                ) : framed ? (
                  <p className="entry-note" role="status">
                    jarvis 에서 블라썸을 다시 열어 주세요.
                  </p>
                ) : failed ? (
                  <div className="entry-note is-bad" role="alert">
                    <p>{failed === "offline" ? "인터넷에 연결되지 않았어요. 연결되면 다시 불러올게요." : "잠깐 문제가 생겨 들어오는 길을 불러오지 못했어요."}</p>
                    <button type="button" className="entry-link is-retry" onClick={onRetry}>
                      다시 시도하기
                    </button>
                  </div>
                ) : (
                  <p className="entry-note" role="status">
                    들어오는 길을 준비하고 있어요. 잠시 뒤에 다시 와 주세요.
                  </p>
                )}
                {!invited && shown.length > 0 && (
                  <button
                    type="button"
                    className="entry-link"
                    aria-expanded={asking}
                    onClick={() => {
                      opened.current = true;
                      setAsking((v) => !v);
                    }}
                  >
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
          <a href="/licenses">오픈소스</a>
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
 * 초대 코드 칸. 여섯 글자를 다 적으면 어느 블라썸의 코드인지 찾아 칸 바로 아래 한 자리에 알린다: 적는 동안은 안내(한글 자판이면
 * 영문으로 바꾸라고), 찾으면 초대장 한 장, 없으면 오류(칸도 잘못된 것으로 표시), 코드 탓이 아닌 까닭으로 확인하지 못했으면 그
 * 까닭과 다시 확인하기. 그 자리는 aria-live 라 화면 낭독기도 바로 읽는다. 붙여 넣은 하이픈·빈칸은 저절로 뺀다(lib/invite-code).
 */
function InviteCodeField({
  lookup,
  error,
  after,
  onRetry,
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
  /** 코드 탓이 아닌 까닭으로 확인하지 못했을 때 다시 묻기 */
  onRetry?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  fieldRef?: Ref<HTMLDivElement>;
  onChange: (code: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  const id = useId();
  const bad =
    error ??
    (lookup.at === "none" ? "이 코드로는 블라썸을 찾지 못했어요. 상대에게 다시 받아 주세요." : lookup.at === "typo" ? "초대 코드에는 0·1·I·O 가 들어가지 않아요. 다시 한 번 봐 주세요." : undefined);
  const hangul = HANGUL.test(String(input.value ?? ""));
  return (
    <div ref={fieldRef} className="entry-field">
      <label className="entry-label" htmlFor={id}>
        초대 코드
      </label>
      <input
        ref={inputRef}
        id={id}
        className="entry-input is-code"
        onChange={(e) => onChange(tidyCode(e.target.value))}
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
        ) : UNSURE.has(lookup.at) ? (
          <>
            <p className="entry-hint is-unsure">{unsureText(lookup.at, "코드")}</p>
            {onRetry && RETRYABLE.has(lookup.at) && (
              <button type="button" className="entry-link is-retry" onClick={onRetry}>
                다시 확인하기
              </button>
            )}
          </>
        ) : (
          <p className="entry-hint">
            {hangul ? "한글 자판으로 적고 있어요. 영문으로 바꿔서 적어 주세요." : lookup.at === "looking" ? "어느 블라썸의 코드인지 찾고 있어요." : "상대의 블라썸 설정이나 초대 카드에 있는 여섯 글자예요."}
          </p>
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
 * 앱 안 브라우저 알림: 그 안에서는 Google 로그인이 막힌다고 말하고 바깥 브라우저로 열게 한다. 단추 위에 두 줄 안쪽의 한
 * 덩어리이고, 할 일은 글 끝에 붙는 글자 단추다. 안드로이드 카카오톡은 단추가 바로 넘겨 주니 어디서 열라는 말을 덧붙이지
 * 않고, 그 밖에는 주소를 복사해 사파리·크롬 주소창에 붙여 넣게 한다.
 */
function InAppNote({ inApp, onOpen }: { inApp: InApp; onOpen: () => void }) {
  const hands = inApp.app === "kakaotalk" && inApp.android;
  const browser = inApp.android ? "크롬 같은 브라우저" : "사파리";
  return (
    <p className="entry-note" role="status">
      {inAppName(inApp)} 안에서는 Google 로그인이 막혀요.{hands ? " " : ` ${browser}에서 열어 주세요. `}
      <button type="button" className="entry-note-act" onClick={onOpen}>
        {hands ? "바깥 브라우저로 열기" : "주소 복사하기"}
      </button>
    </p>
  );
}

/**
 * 다른 계정 로그인 단추들. 페이지를 통째로 그쪽 로그인 화면으로 옮긴다. 색과 표시는 두 회사의 단추 안내를 따른다:
 * 네이버는 초록 바탕에 흰 N, Google 은 흰 바탕과 가는 테두리(밤에는 Google 안내의 중립 회색 #F2F2F2)에 네 색 G.
 */
function OauthButtons({
  providers,
  invite,
  blocked = [],
  onBlocked,
}: {
  providers: readonly Provider[];
  invite: string;
  /** 이 화면에서는 막히는 공급자(앱 안 브라우저의 Google): 누르면 그쪽으로 가지 않고 바깥 브라우저로 */
  blocked?: readonly Provider[];
  onBlocked?: () => void;
}) {
  return (
    <div className="entry-oauths">
      {providers.map((p) => (
        <a
          key={p}
          className={`entry-oauth is-${p}`}
          href={oauthStart(p, invite)}
          onClick={(e) => {
            if (!blocked.includes(p)) return;
            e.preventDefault();
            onBlocked?.();
          }}
        >
          <ProviderMark provider={p} className="entry-oauth-mark" />
          {PROVIDER_TEXT[p].start}
        </a>
      ))}
    </div>
  );
}

type SignupField = "homeName" | "invite" | "name";

/**
 * 네이버·Google 에서 처음 보는 계정이 돌아왔다: 새 블라썸을 만들거나, 초대 코드로 들어가거나, 이미 이어 둔 다른 계정으로 들어가
 * 그 사람에게 이 계정을 잇는다(start?keep=1). 이름 칸에는 그쪽의 별명·이름을 먼저 채운다.
 * 빈 칸은 브라우저 말풍선이 아니라 그 칸 아래에 말하고 그 칸으로 손을 옮긴다. 고친 칸의 말은 적기 시작하면 지운다.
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
  /** 처음 화면으로 돌아간다. note 는 그 화면의 단추 위에 남길 말(확인한 지 오래됐을 때) */
  onLeave: (note?: string) => void;
}) {
  const t = PROVIDER_TEXT[provider];
  // 코드 없이 온 계정은 길을 미리 고르지 않는다: 상대가 먼저 만든 사람이 '새로 만들기'를 그대로 눌러 블라썸이 둘 생기지 않게.
  const [how, setHow] = useState<"create" | "join" | "have" | null>(invited ? "join" : null);
  const [name, setName] = useState(nickname);
  const [homeName, setHomeName] = useState("");
  const [meals, setMeals] = useState<MealTimes>(DEFAULT_MEALS);
  const [code, setCode] = useState(invited);
  const [lookup, retry] = useInvite(how === "join" ? code : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at?: "how" | SignupField; text: string } | null>(null);
  const refs = useRef<Partial<Record<SignupField, HTMLInputElement | null>>>({});
  const firstChoice = useRef<HTMLInputElement>(null);
  const title = useId();
  const howNote = useId();

  /** 보내기 전에 빈 칸을 위에서부터 하나 찾는다(서버도 같은 것을 다시 본다) */
  function missing(): { at: SignupField; text: string } | null {
    if (how === "create" && !homeName.trim()) return { at: "homeName", text: "블라썸 이름을 적어 주세요." };
    if (how === "join" && codeOf(code).length < 6) return { at: "invite", text: "초대 코드 여섯 글자를 적어 주세요." };
    if (!name.trim()) return { at: "name", text: "내 이름을 적어 주세요." };
    return null;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!how) {
      setError({ at: "how", text: "새 블라썸을 만들지, 상대가 만든 블라썸에 들어갈지 골라 주세요." });
      firstChoice.current?.focus();
      return;
    }
    const empty = missing();
    if (empty) {
      setError(empty);
      refs.current[empty.at]?.focus();
      return;
    }
    // 이미 없는 코드라고 들은 코드는 보내지 않는다: 칸 아래의 그 말로 손을 옮긴다
    if (how === "join" && (lookup.at === "none" || lookup.at === "typo")) {
      setError(null);
      refs.current.invite?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const r = await post<{ me: Me }>("/auth/pending/signup", { name, mode: how, homeName, invite: code, ...(how === "create" ? { meals } : {}) });
      history.replaceState(null, "", `/h/${r.me.home}`);
      onDone(r.me);
    } catch (err) {
      setBusy(false);
      // 확인한 계정이 쓸 수 없게 됐다: 이 카드에는 고칠 길이 없으니 처음 화면의 단추 위에서 말한다
      if (err instanceof ApiError && err.code === "oauth_expired") return onLeave(`${t.by} 확인한 지 시간이 지났어요. 아래 '${t.start}'를 한 번 더 눌러 주세요.`);
      if (err instanceof ApiError && err.code === "oauth_taken") return onLeave(err.message);
      const at = err instanceof ApiError && err.code === "bad_invite" ? "invite" : undefined;
      const text = !(err instanceof ApiError) ? "가입하지 못했어요. 다시 해 주세요." : err.code === "offline" ? "인터넷에 연결되지 않았어요. 연결되면 다시 눌러 주세요." : err.message;
      setError({ at, text });
      if (at) refs.current[at]?.focus();
    }
  }

  /** 칸을 고치기 시작하면 그 칸의 말을 지운다 */
  const edited = (f: SignupField) => {
    if (error?.at === f) setError(null);
  };
  const bind = (f: SignupField) => ({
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
          <button type="button" className="entry-link" onClick={() => setHow(null)}>
            쓰던 계정이 없어요
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="entry-form" noValidate>
          <fieldset className="entry-how" aria-describedby={error?.at === "how" ? howNote : undefined}>
            <legend className="entry-label">어떻게 시작할까요</legend>
            <div className="entry-choices">
              {(
                [
                  ["create", "새 블라썸 만들기", "내가 먼저 만들고 상대를 불러요"],
                  ["join", "초대받았어요", "상대가 먼저 만들었으면 코드로 들어가요"],
                ] as const
              ).map(([v, label, sub], i) => (
                <label key={v} className="entry-choice">
                  <input
                    ref={i === 0 ? firstChoice : undefined}
                    type="radio"
                    name="oauth-how"
                    value={v}
                    checked={how === v}
                    onChange={() => {
                      setHow(v);
                      if (error?.at === "how") setError(null);
                    }}
                    className="sr-only"
                  />
                  <span className="entry-choice-title">{label}</span>
                  <span className="entry-choice-sub">{sub}</span>
                </label>
              ))}
            </div>
            {error?.at === "how" && (
              <p id={howNote} className="entry-error" role="alert">
                {error.text}
              </p>
            )}
          </fieldset>
          {how === "create" ? (
            <>
              <TextField
                key="homeName"
                label="블라썸 이름"
                hint="이웃에게 보이는 이름이에요. 나중에 바꿀 수 있어요."
                value={homeName}
                onChange={(e) => {
                  setHomeName(e.target.value);
                  edited("homeName");
                }}
                maxLength={16}
                placeholder="예: 햇살 드는 방"
                required
                {...bind("homeName")}
              />
              <MealTimesField look="entry" legend="끼니 시각" hint="이 시각마다 식탁에 둘의 밥이 차려져요. 한 시간 안에 안 먹으면 냉장고로 들어가요." value={meals} onChange={setMeals} />
            </>
          ) : (
            how === "join" && (
              <InviteCodeField
                key="invite"
                lookup={lookup}
                onRetry={retry}
                after="들어가면 그 블라썸에 함께 살아요."
                value={code}
                onChange={(v) => {
                  setCode(v);
                  edited("invite");
                }}
                required
                {...bind("invite")}
              />
            )
          )}
          <TextField
            label="내 이름"
            hint="블라썸에서 불릴 이름이에요."
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              edited("name");
            }}
            maxLength={10}
            autoComplete="nickname"
            required
            {...bind("name")}
          />
          {error && !error.at && (
            <p className="entry-error" role="alert">
              {error.text}
            </p>
          )}
          {/* 길을 고르기 전에는 지금 할 일이 고르기라서 단추가 등불을 켜지 않는다(누르면 고르라고 한다) */}
          <button className={`entry-go${how ? "" : " is-idle"}`} disabled={busy}>
            {busy ? (how === "create" ? "블라썸을 만드는 중" : "들어가는 중") : how === "create" ? "블라썸 만들기" : how === "join" ? "블라썸에 들어가기" : "시작하기"}
          </button>
          {others.length > 0 && (
            <button type="button" className="entry-link" onClick={() => setHow("have")}>
              {others.length === 1 ? `${PROVIDER_TEXT[others[0]].by} 가입한 적이 있어요` : "다른 계정으로 가입한 적이 있어요"}
            </button>
          )}
        </form>
      )}
      <button type="button" className="entry-link is-quiet" onClick={() => onLeave()}>
        처음 화면으로 돌아가기
      </button>
    </section>
  );
}
