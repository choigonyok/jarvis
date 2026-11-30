// 설정의 '이 기기로 알림 받기' 한 줄(웹 푸시, src/lib/push.ts). 상대가 한 일과 다가오는 기념일이 이 기기의 알림으로 온다.
// jarvis 안(프레임)이거나 서버에 열쇠가 없으면 그리지 않는다. 아이폰·아이패드의 사파리에서는 켜는 단추 대신 홈 화면에
// 추가하는 법을, 브라우저가 알림을 막았으면 설정에서 풀라는 말을 띄운다.

import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { ApiError, get } from "../lib/api";
import { EMBEDDED } from "../lib/embed";
import { josa } from "../lib/josa";
import { appleName, disablePush, enablePush, pushState, pushSupport, type PushSupport } from "../lib/push";
import { useToast } from "../lib/toast";

export function PushSetting() {
  const toast = useToast();
  /** 서버의 공개 열쇠. undefined 는 묻는 중, null 은 꺼진 기능 */
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [support, setSupport] = useState<PushSupport>(pushSupport);
  /** 이 기기가 알림을 받고 있나. null 은 확인하는 중 */
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (EMBEDDED) return;
    let alive = true;
    get<{ key: string | null }>("/push/key").then(
      (r) => alive && setKey(r.key),
      () => alive && setKey(null),
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!key || support !== "ok") return;
    let alive = true;
    pushState(key).then(
      (v) => alive && setOn(v),
      () => alive && setOn(false),
    );
    return () => {
      alive = false;
    };
  }, [key, support]);

  if (EMBEDDED || !key) return null;

  async function toggle() {
    if (busy || !key) return;
    setBusy(true);
    try {
      if (on) {
        await disablePush();
        setOn(false);
        toast.show("이 기기로는 알림을 받지 않아요");
      } else {
        const r = await enablePush(key);
        if (r === "on") {
          setOn(true);
          toast.show("이 기기로 알림을 받아요");
        } else if (r === "denied") setSupport("denied");
        else toast.show("알림을 허용해야 받을 수 있어요");
      }
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : on ? "알림을 끄지 못했어요. 다시 해 주세요" : "알림을 켜지 못했어요. 다시 해 주세요");
    } finally {
      setBusy(false);
    }
  }

  const note =
    support === "ios-needs-home-screen"
      ? `${josa(appleName(), "은", "는")} 공유 → 홈 화면에 추가로 연 블라썸에서 켤 수 있어요`
      : support === "denied"
        ? "이 브라우저에서 블라썸 알림이 막혀 있어요. 브라우저 설정에서 알림을 허용해 주세요"
        : support === "unsupported"
          ? "이 브라우저에서는 알림을 받을 수 없어요"
          : null;

  return (
    <div className="rounded-xl bg-glass p-3">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-well text-dim" aria-hidden="true">
          <Bell className="size-[18px]" strokeWidth={1.8} />
        </span>
        <p className="min-w-0 flex-1 text-ui">
          <span className="block font-semibold">이 기기로 알림 받기</span>
          <span className="block text-aside text-dim">상대가 일기를 쓰거나 방을 돌보거나 콕 찌르면, 기념일이 다가오면 알려요</span>
        </p>
        {support === "ok" && (
          <button
            type="button"
            className={`btn ${on ? "btn-pill" : "btn-raised"} min-h-[44px] shrink-0 px-4 text-ui`}
            disabled={busy || on === null}
            aria-label={on ? "이 기기로 알림 받기 끄기" : "이 기기로 알림 받기 켜기"}
            onClick={toggle}
          >
            {on ? "끄기" : "켜기"}
          </button>
        )}
      </div>
      {note && <p className="mt-2 text-aside text-dim">{note}</p>}
    </div>
  );
}
