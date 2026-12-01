-- 넣어 두기는 수납 가구로: 넣어 둔 물건(place = 'storage')은 방에 놓인 수납 가구 하나 안에 든다(inside = 그 가구의 id).
-- 가구마다 칸 수는 shared/catalog.ts 의 holds 다. 어느 가구에도 들지 않은 물건(inside 없음)은 처음 가구를 놓을 때 서랍장에 담는다.
ALTER TABLE items ADD COLUMN inside TEXT;
CREATE INDEX items_inside ON items (inside);

-- 처음 가구(서랍장·옷걸이 스탠드)를 놓았는가. 새 블라썸은 처음 물건에 들어 있어 1 로 만든다.
ALTER TABLE couples ADD COLUMN kit INTEGER NOT NULL DEFAULT 0;
