-- 즐거움(shared/goods.ts 의 FUN): 그 블라썸에서 TV·음악이 켜진 때(ms, 꺼져 있으면 NULL). 켜고 끌 때 서버가 맞춘다(worker/home.ts 의 syncFun).
-- 즐거움 값은 예전 '기분'의 칸(users.mood)을 그대로 쓴다. 지금 켜져 있는 TV·음악은 이 마이그레이션을 돌린 때부터 센다.
ALTER TABLE couples ADD COLUMN tv_at INTEGER;
ALTER TABLE couples ADD COLUMN music_at INTEGER;
UPDATE couples SET tv_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
  WHERE id IN (SELECT couple_id FROM items WHERE place = 'room' AND onoff = 1 AND key IN ('tv_stand', 'wall_tv'));
UPDATE couples SET music_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
  WHERE id IN (SELECT couple_id FROM items WHERE place = 'room' AND onoff = 1 AND key IN ('record_player', 'wall_records', 'piano', 'keyboard_synth', 'guitar_stand', 'wall_guitar'));
