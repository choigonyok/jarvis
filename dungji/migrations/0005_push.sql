-- 이 기기로 알림 받기(웹 푸시): 브라우저가 준 구독(알림 주소와 암호화 열쇠). 한 사람이 기기 다섯 대까지(worker/push.ts).
-- session_hash 는 켠 로그인(sessions 의 token_hash): 그 기기에서 나가면 지운다. 로그인 기간이 끝나도 구독은 남는다.
-- vapid 는 구독할 때의 서버 공개 열쇠: 서버 열쇠를 바꾸면 옛 구독으로는 보낼 수 없어 지운다. ok_at 은 마지막으로 받은 때.

CREATE TABLE push_subs (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session_hash TEXT,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  vapid TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  ok_at INTEGER
);
CREATE INDEX push_subs_user ON push_subs (user_id, created_at DESC);
CREATE INDEX push_subs_session ON push_subs (session_hash);
