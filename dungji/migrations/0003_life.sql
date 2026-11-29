-- 둘이 사는 둥지: 사람의 모습(캐릭터·옷), 넓어지는 방, 기념일과 연대기, 예쁨과 용돈, 도감, 이웃의 하트·선물·꽃,
-- 누가 놀러 올 수 있나, 막기·신고, 액자 사진, 창밖 날씨.

-- 방 한 변의 칸 수, 둘이 함께 살기 시작한 때(두 번째 사람이 들어온 때)
ALTER TABLE couples ADD COLUMN size INTEGER NOT NULL DEFAULT 7 CHECK (size BETWEEN 7 AND 12);
ALTER TABLE couples ADD COLUMN paired_at INTEGER;
-- 누가 놀러 올 수 있나: all 누구나, neighbors 우리가 놀러 간 둥지만, none 우리만
ALTER TABLE couples ADD COLUMN privacy TEXT NOT NULL DEFAULT 'all' CHECK (privacy IN ('all', 'neighbors', 'none'));
-- 창밖 날씨를 볼 동네(shared/places.ts)와 마지막으로 받아 온 날씨(JSON)
ALTER TABLE couples ADD COLUMN place TEXT;
ALTER TABLE couples ADD COLUMN weather TEXT;

UPDATE couples SET paired_at = (SELECT MAX(u.created_at) FROM users u WHERE u.couple_id = couples.id)
WHERE (SELECT COUNT(*) FROM users u WHERE u.couple_id = couples.id) = 2;

-- 사람마다: 입은 모습(JSON, shared/look.ts), 마지막으로 둥지에 들어온 때
ALTER TABLE users ADD COLUMN look TEXT;
ALTER TABLE users ADD COLUMN seen_at INTEGER NOT NULL DEFAULT 0;
UPDATE users SET seen_at = created_at;

-- 둥지를 옮길 때(떠나기)도 한 둥지에는 둘까지만
CREATE TRIGGER couple_two_move BEFORE UPDATE OF couple_id ON users
BEGIN
  SELECT RAISE(ABORT, 'home_full')
  WHERE (SELECT COUNT(*) FROM users WHERE couple_id = NEW.couple_id AND id <> NEW.id) >= 2;
END;

-- 가진 옷(사람마다). 상대가 사 준 옷이면 from_id.
CREATE TABLE wears (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  from_id TEXT,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- 받은 물건(이웃의 선물, 기념일 선물)이면 1: 팔아도 깃털을 받지 않는다(선물로 깃털을 옮기지 못하게).
ALTER TABLE items ADD COLUMN gift INTEGER NOT NULL DEFAULT 0;

-- 도감: 둥지가 한 번이라도 가져 본 물건
CREATE TABLE collected (
  couple_id TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (couple_id, key)
);
INSERT OR IGNORE INTO collected (couple_id, key, at)
  SELECT couple_id, key, MIN(created_at) FROM items GROUP BY couple_id, key;

-- 둥지가 한 번만 받는 것: 기념일 선물(anniv:…), 세트 보상(set:…), 하루 용돈(allowance:<날>)
CREATE TABLE milestones (
  couple_id TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (couple_id, key)
);

-- 연대기: 둥지에 있었던 일과 그때의 방(JSON, shared/api.ts 의 RoomSnapshot)
CREATE TABLE chronicle (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  room TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX chronicle_couple ON chronicle (couple_id, at DESC);
INSERT INTO chronicle (id, couple_id, kind, title, room, at)
  SELECT 'home-' || id, id, 'home', '둥지를 지었어요', NULL, created_at FROM couples;
INSERT INTO chronicle (id, couple_id, kind, title, room, at)
  SELECT 'pair-' || id, id, 'pair', '둘이 함께 살기 시작했어요', NULL, paired_at FROM couples WHERE paired_at IS NOT NULL;

-- 이웃이 주는 하트: 한 사람이 한 둥지에 하루 한 번
CREATE TABLE hearts (
  home_id TEXT NOT NULL,
  giver_id TEXT NOT NULL,
  day TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (home_id, giver_id, day)
);
CREATE INDEX hearts_day ON hearts (day, home_id);

-- 선물: 다른 둥지가 보낸 물건, 기념일에 둥지가 준 물건(from_couple 이 NULL). 받는 둥지가 열면 방이나 창고로 간다.
CREATE TABLE gifts (
  id TEXT PRIMARY KEY,
  to_couple TEXT NOT NULL,
  from_couple TEXT,
  from_user TEXT,
  key TEXT NOT NULL,
  state TEXT,
  note TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  opened_at INTEGER
);
CREATE INDEX gifts_to ON gifts (to_couple, opened_at);

-- 다녀간 흔적: 이웃이 두고 간 꽃(그날 하루 보인다). 한 사람이 한 둥지에 하루 한 송이.
CREATE TABLE traces (
  home_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  day TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  kind TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (home_id, visitor_id, day)
);

-- 막은 둥지: 그 둥지의 사람은 놀러 오지도, 방명록을 쓰지도, 선물을 보내지도 못한다.
CREATE TABLE blocks (
  couple_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (couple_id, blocked_id)
);

-- 신고: 운영자가 읽는다(README '신고 읽기').
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  target TEXT NOT NULL,
  reason TEXT NOT NULL,
  at INTEGER NOT NULL
);

-- 액자 속 사진: 둘만 본다(손님에게는 흐린 그림만).
CREATE TABLE photos (
  item_id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX photos_couple ON photos (couple_id);
