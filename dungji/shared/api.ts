// 서버가 화면에 돌려주는 모양. 화면과 서버가 같이 읽는다.

import type { FunNow, PetKind, StarPack } from "./goods";
import type { Look } from "./look";
import type { Food, MealTimes } from "./meals";
import type { Act } from "./news";
import type { Outlook } from "./outlook";
import type { Sky } from "./places";
import type { DirtKind, PlantView } from "./rules";

export interface Me {
  id: string;
  login: string;
  name: string;
  home: string; // 내 둥지의 slug
  partner: { id: string; name: string } | null;
  /** 이름을 정했나. jarvis 로 처음 들어온 사람은 false: 화면이 먼저 묻는다. */
  named: boolean;
  /** jarvis 와 이어진 사람(jarvis 의 둥지 화면이 입장권으로 들여보낸다) */
  via: "jarvis" | null;
  /** 생일(MM-DD): 상대가 찜 알림을 받는다 */
  birthday: string | null;
  /** 지금 jarvis 안에서 열려 있나: 이 로그인이 jarvis 입장권으로 생겼다(나가기는 jarvis 가 맡는다). */
  inside: boolean;
  /** 네이버·Google 이 이어져 있나: 현관의 그 단추로 들어온다(worker/oauth.ts) */
  naver: boolean;
  google: boolean;
}

export interface FishItem {
  id: string;
  species: string;
  name: string;
  hunger: number;
  grown: number;
  adult: boolean;
  sick: boolean;
}

export interface ItemView {
  id: string;
  key: string;
  place: "room" | "storage";
  x: number;
  y: number;
  /** 돌린 정도(0~3): 위에서 보아 시계 반대 방향으로 90도씩. 홀수면 가로·세로가 바뀐다. */
  turn: number;
  wall: "left" | "right" | null;
  /** 넣어 둔 물건이 든 수납 가구(shared/storage.ts, 주인에게만 온다) */
  inside?: string | null;
  plant?: PlantView;
  tank?: { clarity: number; capacity: number; fish: FishItem[] };
  /** 받은 물건의 꼬리표: 누가 무슨 날에 줬나 */
  tag?: { from: string; occasion: string | null };
  /** 새긴 글자·날짜 */
  engrave?: Engrave;
  /** 누르면 켜고 끄는 물건을 누른 적 있으면 그 켜짐(1 켬, 0 끔). 없으면 처음 모습(shared/toggles.ts 의 isOn) */
  on?: 0 | 1;
}

/** 각인: 글자 네온의 글자, 기념일 달력의 날짜(YYYY-MM-DD)와 이름 */
export interface Engrave {
  text?: string;
  date?: string;
  label?: string;
}

/** 방 바닥에 놓인 포장 선물(받은 사람이 눌러 푼다). 무엇인지는 풀어야 안다. */
export interface PresentView {
  id: string;
  x: number;
  y: number;
  /** 보는 사람이 받는 사람이다(풀 수 있다) */
  toMe: boolean;
  from: string;
  occasion: string | null;
}

/** 함께 키우는 동물 */
export interface PetView {
  id: string;
  kind: PetKind;
  name: string;
  wear: string | null;
}

/** 오늘 찾아온 날씨 장수(비·눈 오는 날) */
export interface PeddlerView {
  stock: string[];
  sky: "rain" | "snow";
  firstSnow: boolean;
}

/** 이달의 시즌 패스 */
export interface PassView {
  season: string;
  xp: number;
  level: number;
  premium: boolean;
  /** 받은 칸(f3, p3) */
  claimed: string[];
}

export interface Wishes {
  mine: string[];
  partner: string[];
  partnerName: string | null;
}

export interface RoomSet {
  id: string;
  name: string;
  at: number;
  room: RoomSnapshot;
  /** 저장한 뒤 팔거나 선물해 이제 없는 물건 수 */
  missing: number;
}

export interface StarsView {
  stars: number;
  packs: StarPack[];
  history: { delta: number; reason: string; at: number }[];
  /** 충전할 수 있나(토스페이먼츠가 붙었거나 시험 결제를 켠 둥지) */
  payments: boolean;
  /** 돈이 나가지 않는 충전(시험 둥지): 블라썸 안의 시험 결제창이거나 토스페이먼츠 테스트 결제창(worker/paymode.ts) */
  test: boolean;
  /** 어느 결제창으로 받나: 블라썸 안의 시험 결제창(mock), 토스페이먼츠 결제창(toss). 충전할 수 없으면 null */
  via: "mock" | "toss" | null;
}

/** 별 충전 주문(POST /stars/charge 의 답). 결제창을 열기 전에 서버에 남긴 무엇·얼마 */
export interface ChargeView {
  id: string;
  pack: string;
  won: number;
  stars: number;
  via: "mock" | "toss";
  /** 돈이 나가지 않는 충전 */
  test: boolean;
  /** 결제창에 적는 주문 이름 */
  orderName: string;
  /** 토스 결제창을 여는 클라이언트 키(공개 값). 블라썸 안의 시험 결제창이면 null */
  clientKey: string | null;
  /** 토스를 어떻게 여나: 결제창(이 자리에서 바로), 결제위젯(결제 페이지에 결제 수단을 그린다). 블라썸 안의 시험 결제창이면 null */
  kind: "window" | "widget" | null;
}

/** 결제 페이지(/pay/:id)가 읽는 주문(GET /pay/:id, POST /pay/:id/check). 로그인 없이 주문 번호로 읽는다. */
export interface PayView {
  id: string;
  stars: number;
  won: number;
  orderName: string;
  status: "ready" | "paid" | "failed" | "refunded";
  via: "mock" | "toss";
  /** 돈이 나가지 않는 결제(블라썸 안의 시험 결제창, 토스페이먼츠 테스트 키) */
  test: boolean;
  /** 지금 토스 결제창을 열 수 있으면 그 클라이언트 키(공개 값) */
  clientKey: string | null;
  /** 토스를 어떻게 여나(결제창·결제위젯). 열 수 없으면 null */
  kind: "window" | "widget" | null;
  /** 주문한 사람이 보고 있으면 돌아갈 곳(그 블라썸의 별 칸) */
  back: string | null;
}

/** 결제를 마친 답(POST /stars/charge/:id/pay) */
export interface ChargeDone {
  /** 그 주문으로 받은 별 */
  added: number;
  /** 지금 내 별 */
  stars: number;
  /** 이미 결제를 마친 주문이었다(두 번 눌렀다): 별은 그때 한 번만 들어왔다 */
  already: boolean;
}

export interface ContestEntryView {
  id: string;
  title: string;
  home: string;
  slug: string;
  room: RoomSnapshot;
  score: number;
  wins: number;
  shown: number;
  place: number | null;
  mine: boolean;
}

export interface ContestView {
  week: string;
  theme: string;
  /** 투표가 끝나는 날(일요일) */
  until: string;
  mine: ContestEntryView | null;
  top: ContestEntryView[];
  entries: number;
  last: { week: string; theme: string; top: ContestEntryView[] } | null;
  /** 오늘 꽃잎을 받은 투표 수 */
  paidVotes: number;
}

export interface WidgetView {
  token: string | null;
  imageAt: number | null;
}

export interface Member {
  id: string;
  name: string;
  online: boolean;
  /** 입은 모습(shared/look.ts) */
  look: Look;
  /** 마지막으로 둥지에 있었던 때: 들어온 때, 마지막 창을 닫았으면 닫은 때(며칠째 비웠는지 - 캐릭터가 창가에서 기다린다, 잠든 상대가 언제부터 자는지) */
  seenAt: number;
  /** 배부름·깨끗함·즐거움(mood)(0~100, 답한 때의 값, shared/goods.ts 의 tickCare) */
  full: number;
  clean: number;
  mood: number;
  /** 행복도(0~100): 배부름·깨끗함(몸·방 청결도의 평균)·즐거움의 평균(shared/goods.ts 의 happyOf, 답한 때의 값) */
  happy: number;
}

/** 날짜별 평균 행복도(한국 날짜, 그날 매시간 적은 행복도의 평균). 적은 것이 없는 날은 null */
export interface HappyDay {
  day: string;
  avg: number | null;
}

/** 누가 놀러 올 수 있나: 누구나, 우리가 놀러 간 둥지(이웃)만, 우리만 */
export type Privacy = "all" | "neighbors" | "none";

/** 이웃이 두고 간 꽃(하루 동안) */
export interface Trace {
  id: string;
  x: number;
  y: number;
  kind: string;
  name: string;
  home: string;
  slug: string;
  at: number;
}

/** 연대기에 남긴 그때의 방 */
export interface RoomSnapshot {
  size: number;
  wallpaper: string;
  floor: string;
  items: { key: string; x: number; y: number; turn: number; wall: "left" | "right" | null; engrave?: Engrave }[];
}

export interface ChronicleEntry {
  id: string;
  kind: string;
  title: string;
  at: number;
  room: RoomSnapshot | null;
}

export interface GiftView {
  id: string;
  key: string;
  note: string;
  /** 보낸 둥지(기념일 선물이면 null: 둥지가 준 것) */
  from: { name: string; home: string; slug: string } | null;
  at: number;
}

/** 이번 주 하트를 많이 받은 둥지 */
export interface BestHome {
  slug: string;
  name: string;
  members: string[];
  hearts: number;
}

export interface Wardrobe {
  /** 산 옷과 받은 옷(누구나 가진 것은 빼고) */
  owned: string[];
  /** 받은 옷: 누가 줬나 */
  gifts: Record<string, string>;
  /** 상대가 가진 옷과 상대에게 가는 중인 옷(풀지 않은 상자): 선물할 수 없는 것. 상대가 없으면 빈 목록. */
  partnerHas: string[];
  look: Look;
  /** 옷 자리: 방의 옷 가구가 걸 수 있는 벌 수와 둘이 가진 옷(가는 중인 상자 포함, shared/storage.ts) */
  closet: { hangs: number; used: number };
}

export interface CollectionView {
  /** 한 번이라도 가져 본 물건 */
  keys: string[];
  /** 세트마다: 지금 방에 다 놓였나, 보상을 받았나 */
  sets: { key: string; done: boolean; claimed: boolean }[];
}

export interface Visitor {
  name: string;
  home: string;
  slug: string;
}

export interface HomeView {
  id: string;
  slug: string;
  name: string;
  intro: string;
  since: string | null;
  /** 방 한 변의 칸 수 */
  size: number;
  /** 둘이 둥지에서 함께한 날(두 번째 사람이 들어온 날이 1일째, 혼자면 0) */
  together: number;
  /** 오늘이 기념일이면 그 이름(100일, 1주년): 방이 잔치 차림이 된다 */
  anniversary: string | null;
  /** 다음 기념일(처음 만난 날을 적었으면) */
  nextAnniversary: { label: string; day: string; inDays: number } | null;
  /** 예쁨(0~100, shared/beauty.ts) */
  beauty: number;
  /** 창밖 날씨(동네를 정했으면) */
  weather: { sky: Sky; temp: number; place: string } | null;
  /** 오늘 이웃이 두고 간 꽃 */
  traces: Trace[];
  /** 오늘 받은 하트, 보는 사람이 오늘 하트를 줬나 */
  hearts: { today: number; mine: boolean };
  /** 사진을 넣은 액자: 둘에게는 사진 판(at), 손님에게는 null(흐리게 가린다) */
  photos: Record<string, number | null>;
  wallpaper: string;
  floor: string;
  /** 창밖 풍경: 방의 모든 창문에 보인다(null 이면 하늘만). 연대기·집들이에 남긴 그때의 방에는 없다. */
  outlook?: Outlook | null;
  /** 즐거움: 그 블라썸에서 TV·음악이 켜진 때(꺼져 있으면 null, shared/goods.ts 의 FUN) */
  fun?: FunNow;
  members: Member[];
  cleanliness: number;
  dirt: { id: string; x: number; y: number; kind: DirtKind }[];
  items: ItemView[];
  visits: { today: number; total: number; recent: Visitor[] };
  /** 보는 사람이 이 둥지의 주인인가 */
  owner: boolean;
  /** 주인에게만 */
  coins?: number;
  themes?: string[];
  invite?: string | null;
  listed?: boolean;
  /** 손님에게만: 오늘 이 방에서 더 치울 수 있는 먼지 */
  helpLeft?: number;
  /** 주인에게만: 이웃의 마지막 방명록, 상대의 마지막 일기(새 글 점) */
  news?: { guestbook: number | null; diary: number | null };
  /** 주인에게만: 누가 놀러 올 수 있나, 날씨를 볼 동네 */
  privacy?: Privacy;
  place?: string | null;
  /** 주인에게만: 열지 않은 선물 수 */
  gifts?: number;
  /** 방 바닥의 포장 선물 */
  presents: PresentView[];
  /** 함께 키우는 동물 */
  pets: PetView[];
  /** 주인에게만: 냉장고의 음식 수(남은 끼니와 꽃잎으로 산 도시락, shared/meals.ts) */
  meals?: number;
  /** 주인에게만: 냉장고의 음식 하나하나(넣은 차례): 무엇이고 언제 넣었나 */
  food?: Food[];
  /** 주인에게만: 방에 놓인 냉장고들의 칸(음식을 이만큼 넣어 둔다) */
  fridge?: number;
  /** 주인에게만: 아침·점심·저녁을 차리는 시각(한국 시각 자정부터 분) */
  mealTimes?: MealTimes;
  /** 식탁의 접시(사람마다 하나): 누구 몫, 무엇이 올랐나, 올린 때, 치우는 때(올린 지 한 시간), 냉장고에서 꺼내 차렸나. 비었으면 빈 목록 */
  plates?: PlateView[];
  /** 주인에게만: 내가 꽃잎 내역을 본 뒤로 행복도로 받은 꽃잎(꽃잎 칩의 새 표시) */
  petalNew?: number;
  /** 주인에게만: 보는 사람의 별, 둥지가 가진 것(몸짓·네컷·동물 옷), 이달의 패스, 오늘의 날씨 장수, 둘의 생일 */
  stars?: number;
  unlocks?: string[];
  pass?: PassView;
  peddler?: PeddlerView | null;
  birthdays?: Record<string, string | null>;
  /** 주인에게만: 별을 돈으로 살 수 있나(결제가 붙었나). 아니고 별도 없으면 화면이 별로 사는 것을 감춘다. */
  payments?: boolean;
  /** 주인에게만, 만든 지 두 주 안의 블라썸: 첫 주 안내의 칸(물건 들이기, 첫 일기, 이웃 놀러 가기)을 했나 */
  firsts?: { bought: boolean; diary: boolean; visited: boolean };
}

/** 식탁 접시 하나(화면에 보내는 모양, shared/meals.ts 의 Plate 에 치우는 때를 더했다) */
export interface PlateView {
  who: string;
  food: Food;
  at: number;
  until: number;
  set?: boolean;
}

export interface Reward {
  delta: number;
  reason: string;
}

export interface HomeResponse {
  home: HomeView;
  rewards: Reward[];
  /** 방금 산 물건(놓인 곳): 화면이 그 물건을 고른 채 꾸미기로 들어간다 */
  added?: { id: string; place: "room" | "storage" };
}

export interface Neighbor {
  slug: string;
  name: string;
  intro: string;
  members: string[];
  cleanliness: number;
  visits: number;
  activeAt: number;
  /** 목록에 그리는 작은 방(방에 놓인 물건만) */
  room?: RoomSnapshot;
}

export interface DiaryEntry {
  authorId: string;
  author: string;
  mood: string;
  body: string;
  updatedAt: number;
}

export interface DiaryComment {
  id: string;
  authorId: string;
  author: string;
  body: string;
  at: number;
}

export interface DiaryDay {
  day: string;
  entries: DiaryEntry[];
  comments: DiaryComment[];
}

export interface DiaryMonth {
  month: string;
  days: Record<string, { authors: string[]; comments: number }>;
}

export interface GuestEntry {
  id: string;
  author: string;
  authorId: string;
  home: string;
  slug: string;
  body: string;
  secret: boolean;
  /** 비밀글이라 이 사람에게는 안 보인다 */
  hidden: boolean;
  reply: string | null;
  replyAt: number | null;
  at: number;
  canDelete: boolean;
}

/** 이웃 피드에 올린 사람: 이름, 캐릭터 모습(얼굴), 지금 사는 블라썸 */
export interface PostAuthor {
  id: string;
  name: string;
  look: Look;
  home: string;
  slug: string;
  /** 내가 쓴 글 */
  mine: boolean;
  /** 우리 블라썸 사람(나 또는 함께 사는 사람) */
  ours: boolean;
}

/** 이웃 피드의 게시물(사진과 글) 또는 그 아래 댓글 */
export interface PostView {
  id: string;
  author: PostAuthor;
  body: string;
  /** 사진들의 가로·세로(게시물만, 차례대로). 사진은 /api/posts/:id/photos/:차례 */
  photos: [number, number][];
  at: number;
  /** 댓글이면 게시물 id */
  parent: string | null;
  /** 댓글 수(게시물) */
  replies: number;
  likes: number;
  /** 내가 좋아요를 눌렀다 */
  liked: boolean;
  /** 내가 지울 수 있다(내 것, 내 게시물에 달린 댓글) */
  canDelete: boolean;
}

/** 게시물 모음: 피드 전체 또는 한 사람의 것. 20개씩, more 면 그 앞 것이 더 있다. */
export interface PostPage {
  posts: PostView[];
  more: boolean;
  /** 한 사람의 것을 볼 때 그 사람과 게시물 수(없어도 이름과 블라썸을 보인다) */
  author?: PostAuthor & { count: number };
}

/** 게시물 하나와 그 아래 댓글(오래된 것부터) */
export interface PostThread {
  post: PostView;
  replies: PostView[];
}

export interface LedgerRow {
  delta: number;
  reason: string;
  by: string | null;
  at: number;
}

export const MOODS = ["sun", "cloud", "rain", "snow", "heart", "tired"] as const;
export type Mood = (typeof MOODS)[number];
export const MOOD_NAMES: Record<Mood, string> = {
  sun: "맑음",
  cloud: "흐림",
  rain: "비",
  snow: "눈",
  heart: "두근",
  tired: "지침",
};

/** 놀러 와 있는 사람(그 둥지의 실시간 통로에 들어온 이웃) */
export interface Guest {
  id: string;
  name: string;
  home: string;
  slug: string;
  look: Look;
}

/**
 * 사람 하나가 어디로 가서 무엇을 하나: 손으로 시킨 것. 받은 창은 같은 길을 찾아 같은 박자로 움직인다(src/life).
 * to 는 바닥의 한 점이거나 물건의 자리(item 의 spot 번째). at 은 서버 시각, until 이 지나면 저절로 지내기로 돌아간다.
 */
export interface Plan {
  who: string;
  from: [number, number];
  /** 바닥의 점(face 가 있으면 닿은 뒤 그쪽을 본다 - 물건 앞에 섰을 때 물건 쪽) 또는 물건의 자리 */
  to: { x: number; y: number; face?: number } | { item: string; spot: number };
  at: number;
  until: number;
}

/** 몸짓: 사람끼리(손 흔들기·안기 …), 커플 몸짓(hands·piggyback·lap), 돌보기(feed·wash·play - 상대를 돌보면 to 가 상대, 나를 돌보면 to 없이) */
export type Emote = "wave" | "hug" | "five" | "poke" | "heart" | "dance" | "hands" | "piggyback" | "lap" | "feed" | "wash" | "play";

/** 실시간 통로(웹소켓)로 오가는 말 */
export type LiveMessage =
  | { type: "presence"; online: string[]; guests?: Guest[] }
  /** 몸 움직임: 누가 손으로 시켰다 */
  | { type: "plan"; plan: Plan }
  /** 몸짓: from 이 to 에게(안기, 하이파이브, 콕 찌르기) */
  | { type: "emote"; from: string; e: Emote; to?: string; at: number }
  /** 둥지가 바뀌었다. acts·name: 둘 중 한 사람(name)이 우리 둥지에서 한 일(shared/news.ts) */
  | { type: "changed"; what: "home" | "diary" | "guestbook"; by: string; acts?: Act[]; name?: string }
  /** 이어지면 처음 한 번: 이 창의 번호, 서버 시각, 지금 움직이는 사람들의 마지막 계획 */
  | { type: "hello"; sid: string; now?: number; plans?: Plan[] };
