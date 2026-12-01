-- 누르면 켜고 끄는 물건(TV, 스탠드, 레코드 …, shared/toggles.ts): 켰으면 1, 껐으면 0, 아직 누른 적 없으면 NULL
-- (물건의 처음 모습, 불빛은 밤에 켜져 있다). 둘이 함께 보고 놀러 온 이웃도 본다.
ALTER TABLE items ADD COLUMN onoff INTEGER CHECK (onoff IN (0, 1));
