// 블라썸의 서비스 워커: 웹 푸시로 온 알림을 띄우고(worker/push.ts 가 보낸다), 누르면 블라썸을 연다(src/lib/push.ts 가 올린다).
// 화면 파일을 담아 두지 않는다(오프라인·캐시 없음, fetch 를 가로채지 않는다): 배포하면 언제나 새 화면이 뜬다.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    m = {};
  }
  const title = typeof m.title === "string" && m.title ? m.title : "블라썸";
  const options = {
    body: typeof m.body === "string" ? m.body : "",
    icon: "/icon-192.png",
    lang: "ko",
    data: { url: typeof m.url === "string" ? m.url : "/" },
  };
  // 같은 꼬리표의 알림은 한 장으로 바뀐다. renotify 면 바뀌면서 다시 울린다.
  if (typeof m.tag === "string" && m.tag) {
    options.tag = m.tag;
    options.renotify = m.renotify === true;
  }
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const to = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin);
  const path = to.origin === self.location.origin ? to.pathname + to.search : "/";
  event.waitUntil(open(path));
});

/** 열린 블라썸이 있으면 앞으로 가져와 그 주소로 옮기게 하고(새로 고치지 않아 통화가 끊기지 않는다), 없으면 새로 연다. */
async function open(path) {
  const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const here = wins.find((w) => new URL(w.url).origin === self.location.origin);
  if (here) {
    try {
      await here.focus();
      if (new URL(here.url).pathname !== new URL(path, self.location.origin).pathname) here.postMessage({ type: "dungji:open", url: path });
      return;
    } catch {
      // 앞으로 가져오지 못했다: 새로 연다.
    }
  }
  await self.clients.openWindow(path);
}

// 브라우저가 구독을 바꾸면(알림 주소가 새로 나오면) 새 구독을 서버에 맡기고 옛 주소를 지운다.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription;
      const key = old && old.options ? old.options.applicationServerKey : null;
      const sub = event.newSubscription || (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
      if (!sub) return;
      const json = sub.toJSON();
      await fetch("/api/push", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-dungji": "1" },
        body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys, old: old ? old.endpoint : undefined }),
      });
    })().catch(() => undefined),
  );
});
