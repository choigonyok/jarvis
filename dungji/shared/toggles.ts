// 누르면 켜고 끄는 물건: 무엇이 바뀌나(종류)와 처음 모습. 서버(누를 수 있나)와 화면(그림의 켜짐)이 같이 읽는다.
//
// 바닥·러그·매트·벽지, 앉고 눕는 가구, 수납 가구와 옷 가구, 화분·어항, 우편함·사진 액자·창문처럼 누르면 하는 일이
// 따로 있는 물건은 여기에 없다(앉기, 시트 열기, 창밖 보기). 그 밖의 물건은 모두 여기에 있다.
//
// 켜짐은 items.onoff 에 남는다(1 켬, 0 끔, NULL 은 아직 누른 적 없음). 누른 적 없으면 처음 모습이고, 불빛(night)은
// 밤에 켜져 있다. 켜면 그 물건에 사람이 쓰는 자리가 있을 때 내 사람이 쓰러 간다(TV 보기, 책 읽기).

export type ToggleKind =
  /** 불이 켜진다: 스탠드, 초, 네온 */
  | "light"
  /** 화면이 켜진다: TV, 컴퓨터 */
  | "screen"
  /** 돈다: 레코드, 선풍기, 지구본 */
  | "spin"
  /** 열린다: 간식 상자, 냉장고, 휴지통 */
  | "open"
  /** 책을 꺼낸다: 책장, 책 더미 */
  | "books"
  /** 소리가 난다(음표): 피아노, 기타 */
  | "music"
  /** 김·물·불꽃이 오른다: 커피 머신, 가스레인지, 가습기 */
  | "steam"
  /** 바람이 나온다: 공기청정기, 에어컨 */
  | "air"
  /** 상을 차린다: 탁자 위의 찻잔·밥 */
  | "set"
  /** 움직인다: 샌드백, 러닝머신, 모빌 */
  | "motion"
  /** 반짝인다·무엇이 나타난다: 거울, 지도 핀, 다트 */
  | "show";

export interface ToggleDef {
  kind: ToggleKind;
  /** 불빛: 누른 적 없으면 밤에 켜져 있다 */
  night?: boolean;
}

const light = (night = true): ToggleDef => ({ kind: "light", night });
const k = (kind: ToggleKind): ToggleDef => ({ kind });

export const TOGGLES: Record<string, ToggleDef> = {
  // 거실·식탁·책상
  table_low: k("set"),
  table_dining: k("set"),
  table_round: k("set"),
  table_coffee: k("set"),
  table_floor: k("set"),
  island_bar: k("set"),
  chess_table: k("set"),
  warm_table: k("steam"),
  desk: k("screen"),
  desk_computer: k("screen"),
  vanity: light(false),
  // 책
  shelf_book: k("books"),
  bookshelf_low: k("books"),
  bookcase_wide: k("books"),
  book_stack: k("books"),
  // 화면·소리
  tv_stand: k("screen"),
  record_player: k("spin"),
  piano: k("music"),
  keyboard_synth: k("music"),
  guitar_stand: k("music"),
  // 부엌·가전
  fridge_mini: k("open"),
  fridge_big: k("open"),
  kitchen_counter: k("set"),
  stove: k("steam"),
  sink: k("steam"),
  microwave_cart: k("screen"),
  coffee_station: k("steam"),
  washer: k("spin"),
  washer_dryer: k("spin"),
  air_purifier: k("air"),
  humidifier: k("steam"),
  bathtub: k("steam"),
  fan: k("spin"),
  heater: k("light"),
  aircon_stand: k("air"),
  robot_vacuum: k("motion"),
  // 조명
  lamp_floor: light(),
  lamp_arc: light(),
  lamp_paper: light(),
  lamp_mushroom: light(),
  candles: light(),
  lantern: light(),
  firefly_jar: light(),
  lamp_moon: light(),
  // 장식·취미
  snack_box: k("open"),
  easel: k("show"),
  cat_tower: k("motion"),
  cat_bed: k("show"),
  dog_house: k("show"),
  teddy_big: k("show"),
  plush_pile: k("motion"),
  globe: k("spin"),
  telescope: k("show"),
  treadmill: k("motion"),
  bicycle: k("spin"),
  tent: light(false),
  gift_boxes: k("open"),
  xmas_tree: light(),
  pumpkin: light(),
  vase_pampas: k("motion"),
  tree_fig: k("motion"),
  bonsai: k("show"),
  terrarium: light(false),
  punching_bag: k("motion"),
  laundry_basket: k("open"),
  trash_bin: k("open"),
  umbrella_stand: k("open"),
  rain_boots: k("show"),
  // 시즌·기념
  fireplace: light(),
  newyear_table: k("steam"),
  choco_fountain: k("motion"),
  snowman: k("show"),
  sled: k("show"),
  cake_stand: light(),
  balloons: k("motion"),
  memory_tree: light(),
  trophy: k("show"),
  // 벽 장식
  wall_clock: k("show"),
  wall_frame: light(false),
  wall_shelf: light(false),
  wall_garland: k("motion"),
  wall_polaroid: k("motion"),
  wall_poster: k("show"),
  wall_mirror: k("show"),
  wall_neon: light(),
  wall_lights: light(),
  wall_calendar: k("show"),
  wall_corkboard: k("show"),
  wall_ivy: k("motion"),
  wall_guitar: k("music"),
  wall_dartboard: k("show"),
  wall_tapestry: k("motion"),
  wall_map: k("show"),
  wall_frames: light(false),
  wall_sconce: light(),
  wall_tv: k("screen"),
  wall_aircon: k("air"),
  wall_records: k("spin"),
  wall_wreath: light(),
  wall_letters: light(),
  wall_cuckoo: k("show"),
  wall_stocking: k("show"),
  wall_lucky: k("motion"),
  wall_heart_banner: k("motion"),
  wall_rainbow: k("spin"),
  wall_snowflake: k("show"),
  wall_neon_text: light(),
  wall_calendar_date: k("show"),
};

export const toggleOf = (key: string): ToggleDef | null => TOGGLES[key] ?? null;

/** 지금 켜져 있나: 누른 적 있으면 그대로, 없으면 처음 모습(불빛은 밤에 켜짐) */
export function isOn(key: string, onoff: 0 | 1 | null | undefined, night: boolean): boolean {
  const d = TOGGLES[key];
  if (!d) return false;
  if (onoff === 0 || onoff === 1) return onoff === 1;
  return Boolean(d.night && night);
}
