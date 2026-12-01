-- 함께 키우는 동물 돌보기: 배부름·깨끗함·기분(0~100)과 그 값을 잰 때(care_t, ms).
-- 시간이 흐르는 만큼은 읽을 때 계산한다(shared/goods.ts 의 tickPet). 지금 사는 동물은 다 찬 채로 이때부터 센다.
ALTER TABLE pets ADD COLUMN full REAL NOT NULL DEFAULT 100;
ALTER TABLE pets ADD COLUMN clean REAL NOT NULL DEFAULT 100;
ALTER TABLE pets ADD COLUMN mood REAL NOT NULL DEFAULT 100;
ALTER TABLE pets ADD COLUMN care_t INTEGER NOT NULL DEFAULT 0;
UPDATE pets SET care_t = CAST(strftime('%s', 'now') AS INTEGER) * 1000;

-- 둥지의 사료(남은 끼니): 깃털로 한 봉지씩 사서 밥 줄 때 한 끼씩 쓴다. 모자라면 CHECK 가 밥 주기 전체를 되돌린다.
ALTER TABLE couples ADD COLUMN pet_food INTEGER NOT NULL DEFAULT 0 CHECK (pet_food >= 0);
