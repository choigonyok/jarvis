-- 하루 세 끼(shared/meals.ts): 둥지마다 아침·점심·저녁을 차리는 시각(JSON [분, 분, 분], 한국 시각 자정부터. NULL 이면 기본 시각),
-- 끼니를 어디까지 셌나(meal_t, ms. 0 이면 처음 읽은 때부터 센다), 식탁에 차려 둔 접시(plates, JSON {at, meal, who}).
-- 냉장고의 음식은 전부터 있던 couples.meals(도시락 수)를 그대로 쓴다: 남은 밥과 꽃잎으로 산 도시락을 함께 센다.
ALTER TABLE couples ADD COLUMN meal_times TEXT;
ALTER TABLE couples ADD COLUMN meal_t INTEGER NOT NULL DEFAULT 0;
ALTER TABLE couples ADD COLUMN plates TEXT;

-- 행복도 기록(shared/goods.ts 의 happyOf): 매시간 정각에 사람마다 그때의 행복도를 적는다(h = 시각 ms ÷ 1시간).
-- 날짜별 평균 그래프와 오전 10시의 꽃잎(둘의 지난 24시간 평균의 십의 자리)이 읽는다. users.happy(0009)는 더 쓰지 않는다.
CREATE TABLE happy_log (
  user_id TEXT NOT NULL,
  h INTEGER NOT NULL,
  happy INTEGER NOT NULL,
  PRIMARY KEY (user_id, h)
) WITHOUT ROWID;

-- 오전 10시의 꽃잎을 준 날(한 둥지에 하루 한 번): 준 꽃잎과 그때의 평균
CREATE TABLE happy_petals (
  couple_id TEXT NOT NULL,
  day TEXT NOT NULL,
  petals INTEGER NOT NULL,
  avg REAL NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (couple_id, day)
);

-- 꽃잎 내역을 마지막으로 본 때: 그 뒤에 행복도로 받은 꽃잎을 꽃잎 칩에 새 표시로 띄운다
ALTER TABLE users ADD COLUMN ledger_seen INTEGER NOT NULL DEFAULT 0;
