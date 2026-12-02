-- 냉장고의 음식을 하나하나 적는다(shared/meals.ts 의 Food): 남은 끼니(무슨 끼니였나)와 꽃잎으로 산 도시락, 넣은 때. JSON 배열이고
-- 넣은 차례다. couples.meals 는 이 목록의 길이로 함께 바꾼다. NULL 이면 아직 적기 전이라 meals 만큼 언제 샀는지 모르는
-- 도시락으로 보고, 처음 읽을 때 목록으로 적는다.
ALTER TABLE couples ADD COLUMN food TEXT;
