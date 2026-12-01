-- 돌봄은 둘의 캐릭터에게: 사람마다 배부름·깨끗함·기분(0~100)과 그 값을 잰 때(care_t, ms).
-- 시간이 흐르는 만큼은 읽을 때 계산한다(shared/goods.ts 의 tickCare). 지금 있는 사람은 다 찬 채로 이때부터 센다.
-- 0007 의 pets.full·clean·mood·care_t 와 couples.pet_food 는 더 쓰지 않는다(동물은 돌봄 수치가 없다).
ALTER TABLE users ADD COLUMN full REAL NOT NULL DEFAULT 100;
ALTER TABLE users ADD COLUMN clean REAL NOT NULL DEFAULT 100;
ALTER TABLE users ADD COLUMN mood REAL NOT NULL DEFAULT 100;
ALTER TABLE users ADD COLUMN care_t INTEGER NOT NULL DEFAULT 0;
UPDATE users SET care_t = CAST(strftime('%s', 'now') AS INTEGER) * 1000;

-- 둥지의 도시락(남은 개수): 꽃잎으로 사서 밥 먹일 때 하나씩 쓴다. 모자라면 CHECK 가 밥 먹이기 전체를 되돌린다.
-- 동물 사료로 사 둔 끼니는 도시락으로 옮긴다.
ALTER TABLE couples ADD COLUMN meals INTEGER NOT NULL DEFAULT 0 CHECK (meals >= 0);
UPDATE couples SET meals = pet_food;
