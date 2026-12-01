-- 이웃 피드(이웃 탭의 '피드'): 블라썸 사람이 사진(1~4장)과 글을 올리고, 그 아래 댓글(한 겹)과 좋아요를 단다.
-- 게시물은 사람의 것이다: 블라썸 이름·주소는 읽을 때 글쓴이의 지금 블라썸에서 가져온다.
-- 누가 보는지는 그 블라썸에 놀러 갈 수 있는지와 같다(모두·이웃만·둘만, 막기).
CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  -- 댓글이면 게시물 id, 게시물이면 NULL
  parent_id TEXT,
  body TEXT NOT NULL,
  -- 사진들의 가로·세로(JSON [[w,h],...]). 댓글은 '[]'
  media TEXT NOT NULL DEFAULT '[]',
  at INTEGER NOT NULL,
  replies INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX posts_feed ON posts (parent_id, at DESC);
CREATE INDEX posts_author ON posts (author_id, at DESC);

-- 게시물 사진: 화면이 긴 변 1080px 로 줄여 보낸다(보통 150~400KB). 볼 수 있는 사람만 받는다.
CREATE TABLE post_photos (
  post_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (post_id, idx)
);

CREATE TABLE post_likes (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX post_likes_user ON post_likes (user_id);
