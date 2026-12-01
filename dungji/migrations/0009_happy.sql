-- 캐릭터마다 행복도(0~100). 처음은 100 이고, 지금은 아무것도 이 값을 바꾸지 않는다(바뀌는 기준은 나중에 정한다).
-- 홈 응답의 사람(members)에 실려 내 것은 칩 줄에, 상대 것은 상대를 누른 판에 보인다.
ALTER TABLE users ADD COLUMN happy INTEGER NOT NULL DEFAULT 100;
