-- 볼 사람을 늘리고, 갖고 싶게 하고, 살 길을 내고, 버리지 않게: 별(돈으로 사는 재화), 생일·찜, 포장 선물,
-- 꼬리표·각인, 창고 제한 없애기, 방 통째로 저장, 시즌 패스, 둥지가 가진 것(커플 몸짓·네컷·동물 옷),
-- 함께 키우는 동물, 위젯, 주제 집들이.

-- 별: 산 사람의 것(깃털은 둥지 공용). 생일(MM-DD)은 찜 알림에, 위젯 열쇠는 홈 화면 위젯이 읽는 비밀 주소에 쓴다.
ALTER TABLE users ADD COLUMN stars INTEGER NOT NULL DEFAULT 0 CHECK (stars >= 0);
ALTER TABLE users ADD COLUMN birthday TEXT;
ALTER TABLE users ADD COLUMN widget_token TEXT;
CREATE UNIQUE INDEX users_widget_token ON users (widget_token);

CREATE TABLE star_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX star_ledger_user ON star_ledger (user_id, at DESC);

-- 충전 주문: 결제 대행사가 붙으면 ready → paid 로 바뀌며 별이 들어간다.
CREATE TABLE charges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  pack TEXT NOT NULL,
  won INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready', 'paid', 'failed', 'refunded')),
  provider TEXT,
  ref TEXT,
  at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE INDEX charges_user ON charges (user_id, at DESC);

-- 찜: 사람마다 갖고 싶은 것(물건·옷·몸짓·네컷 꾸밈의 키). 상대에게 보인다.
CREATE TABLE wishes (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- 둥지가 가진 것(물건도 옷도 아닌 것): 커플 몸짓, 네컷 프레임·배경·포즈, 동물 옷.
CREATE TABLE unlocks (
  couple_id TEXT NOT NULL,
  key TEXT NOT NULL,
  by_id TEXT,
  at INTEGER NOT NULL,
  PRIMARY KEY (couple_id, key)
);

-- 포장 선물: 상대에게 산 것이 상자로 방 바닥에 놓이고, 받은 사람이 눌러 푼다.
CREATE TABLE presents (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('item', 'wear', 'unlock')),
  key TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  occasion TEXT,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  at INTEGER NOT NULL,
  opened_at INTEGER
);
CREATE INDEX presents_couple ON presents (couple_id, opened_at);

-- 꼬리표(누가 무슨 날에 줬나)와 각인(새긴 글자·날짜)
ALTER TABLE items ADD COLUMN from_id TEXT;
ALTER TABLE items ADD COLUMN occasion TEXT;
ALTER TABLE items ADD COLUMN engrave TEXT;
ALTER TABLE wears ADD COLUMN occasion TEXT;

-- 다 간직하기: 창고에 칸 제한이 없다.
DROP TRIGGER IF EXISTS storage_cap_insert;
DROP TRIGGER IF EXISTS storage_cap_update;

-- 방 통째로 저장하기: 물건마다 자리와 벽지·바닥
CREATE TABLE room_sets (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX room_sets_couple ON room_sets (couple_id, at DESC);

-- 시즌 패스: 둘이 함께 올리는 점수와 받은 칸. 한 사람이 열면(premium) 둘 다.
CREATE TABLE passes (
  couple_id TEXT NOT NULL,
  season TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  premium_by TEXT,
  premium_at INTEGER,
  claimed TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (couple_id, season)
);

-- 함께 키우는 동물
CREATE TABLE pets (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  wear TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX pets_couple ON pets (couple_id);

-- 위젯이 보여 줄 우리 방 그림(화면이 그려 올린다)
CREATE TABLE widget_images (
  couple_id TEXT PRIMARY KEY,
  data BLOB NOT NULL,
  at INTEGER NOT NULL
);

-- 주제 집들이: 주마다 한 둥지에 한 방, 둘 중 하나를 고르는 투표
CREATE TABLE contest_entries (
  id TEXT PRIMARY KEY,
  week TEXT NOT NULL,
  couple_id TEXT NOT NULL,
  title TEXT NOT NULL,
  room TEXT NOT NULL,
  score REAL NOT NULL DEFAULT 1000,
  wins INTEGER NOT NULL DEFAULT 0,
  shown INTEGER NOT NULL DEFAULT 0,
  place INTEGER,
  at INTEGER NOT NULL,
  UNIQUE (week, couple_id)
);
CREATE INDEX contest_week ON contest_entries (week, score DESC);

CREATE TABLE contest_votes (
  week TEXT NOT NULL,
  voter_id TEXT NOT NULL,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  winner TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (week, voter_id, a, b)
);
