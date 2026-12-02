// 선 아이콘: 콘솔과 같은 lucide(같은 판), 같은 굵기. 색은 글자색을 따른다.

import {
  Album,
  Music,
  Refrigerator,
  Bath,
  Moon,
  Soup,
  Volleyball,
  Ban,
  BookHeart,
  Camera,
  CloudSun,
  Expand,
  Flag,
  Flower2,
  Gift,
  Hand,
  HandHeart,
  Heart,
  History,
  Mail,
  MapPin,
  PartyPopper,
  Pointer,
  Shirt,
  ZoomIn,
  ZoomOut,
  Star,
  PawPrint,
  Trophy,
  Smartphone,
  Bookmark,
  Tag,
  Umbrella,
  Snowflake,
  Ticket,
  Images,
  Info,
  Undo2,
  Locate,
  LocateFixed,
  Layers,
  Eye,
  HeartHandshake,
  Footprints,
  Store,
  Copy,
  Download,
  Share2,
  RefreshCw,
  Ellipsis,
  LayoutGrid,
  UserPlus,
  Archive,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowUpLeft,
  ArrowUpRight,
  Armchair,
  BookOpen,
  BrushCleaning,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  DoorOpen,
  Droplet,
  Fish,
  House,
  Leaf,
  Lock,
  LogOut,
  type LucideIcon,
  MessageSquare,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  RotateCw,
  Search,
  ShoppingBag,
  Shuffle,
  Smile,
  Settings,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { createLucideIcon } from "lucide-react";

/** 꽃잎(재화)의 표시: 블라썸 파비콘의 벚꽃 한 송이를 lucide 와 같은 24칸·선으로(꽃잎 끝이 살짝 파였다) */
const Blossom = createLucideIcon("blossom", [
  ["path", { d: "M12 10.87C9.74 9.93 7.96 7.58 8.33 5.33C8.62 3.54 9.65 2.6 10.68 2.6C11.34 2.6 11.77 2.98 12 3.73C12.24 2.98 12.66 2.6 13.32 2.6C14.35 2.6 15.38 3.54 15.67 5.33C16.04 7.58 14.26 9.93 12 10.87Z", key: "p1" }],
  ["path", { d: "M13.07 11.65C13.27 9.22 14.95 6.79 17.21 6.45C19 6.17 20.21 6.86 20.53 7.84C20.74 8.47 20.51 8.99 19.87 9.44C20.65 9.43 21.14 9.72 21.35 10.35C21.67 11.33 21.09 12.6 19.48 13.42C17.45 14.48 14.66 13.51 13.07 11.65Z", key: "p2" }],
  ["path", { d: "M12.66 12.91C15.04 12.35 17.87 13.2 18.89 15.24C19.71 16.86 19.43 18.22 18.59 18.83C18.06 19.22 17.49 19.16 16.86 18.69C17.11 19.44 16.99 19.99 16.46 20.38C15.62 20.99 14.23 20.83 12.96 19.55C11.33 17.95 11.39 15 12.66 12.91Z", key: "p3" }],
  ["path", { d: "M11.34 12.91C12.61 15 12.67 17.95 11.04 19.55C9.77 20.83 8.38 20.99 7.54 20.38C7.01 19.99 6.89 19.44 7.14 18.69C6.51 19.16 5.94 19.22 5.41 18.83C4.57 18.22 4.29 16.86 5.11 15.24C6.13 13.2 8.96 12.35 11.34 12.91Z", key: "p4" }],
  ["path", { d: "M10.93 11.65C9.34 13.51 6.55 14.48 4.52 13.42C2.91 12.6 2.33 11.33 2.65 10.35C2.86 9.72 3.35 9.43 4.13 9.44C3.49 8.99 3.26 8.47 3.47 7.84C3.79 6.86 5 6.17 6.79 6.45C9.05 6.79 10.73 9.22 10.93 11.65Z", key: "p5" }],
  ["circle", { cx: "12", cy: "12", r: "1.9", key: "c" }],
]);

const ICONS: Record<string, LucideIcon> = {
  petal: Blossom,
  upLeft: ArrowUpLeft,
  upRight: ArrowUpRight,
  downLeft: ArrowDownLeft,
  downRight: ArrowDownRight,
  gear: Settings,
  back: ChevronLeft,
  forward: ChevronRight,
  search: Search,
  lock: Lock,
  trash: Trash2,
  reply: CornerDownRight,
  plus: Plus,
  turnLeft: RotateCcw,
  turnRight: RotateCw,
  box: Archive,
  bag: ShoppingBag,
  pencil: Pencil,
  decorate: Armchair,
  info: Info,
  happy: Smile,
  down: ChevronDown,
  drop: Droplet,
  broom: BrushCleaning,
  fish: Fish,
  home: House,
  book: BookOpen,
  calendar: CalendarDays,
  chat: MessageSquare,
  people: Users,
  x: X,
  check: Check,
  shuffle: Shuffle,
  logout: LogOut,
  sparkle: Sparkles,
  leaf: Leaf,
  receipt: ReceiptText,
  door: DoorOpen,
  heart: Heart,
  shirt: Shirt,
  gift: Gift,
  history: History,
  flower: Flower2,
  hand: Hand,
  hug: HandHeart,
  poke: Pointer,
  mail: Mail,
  photo: Camera,
  album: Album,
  grow: Expand,
  block: Ban,
  report: Flag,
  pin: MapPin,
  weather: CloudSun,
  collection: BookHeart,
  party: PartyPopper,
  zoomIn: ZoomIn,
  zoomOut: ZoomOut,
  locate: Locate,
  locateFixed: LocateFixed,
  star: Star,
  paw: PawPrint,
  trophy: Trophy,
  phoneWidget: Smartphone,
  bookmark: Bookmark,
  tag: Tag,
  umbrella: Umbrella,
  snow: Snowflake,
  ticket: Ticket,
  booth: Images,
  layers: Layers,
  eye: Eye,
  together: HeartHandshake,
  steps: Footprints,
  store: Store,
  copy: Copy,
  download: Download,
  share: Share2,
  refresh: RefreshCw,
  more: LayoutGrid,
  dots: Ellipsis,
  invite: UserPlus,
  bowl: Soup,
  bath: Bath,
  ball: Volleyball,
  moon: Moon,
  fridge: Refrigerator,
  music: Music,
  undo: Undo2,
};

export function Icon({ name, className = "size-5", title, strong }: { name: string; className?: string; title?: string; strong?: boolean }) {
  const C = ICONS[name] ?? Sparkles;
  return title ? (
    <C className={className} strokeWidth={strong ? 2.1 : 1.8} role="img" aria-label={title} />
  ) : (
    <C className={className} strokeWidth={strong ? 2.1 : 1.8} aria-hidden />
  );
}

/** 별 수: 사람마다 돈으로 사는 재화. 꽃잎과 같은 짜임, 다른 표시. */
export function Stars({ n, className = "" }: { n: number; className?: string }) {
  return (
    <span className={`tnum inline-flex items-center gap-1 ${className}`}>
      <Star className="size-[1em] text-[#D9A520]" strokeWidth={1.9} aria-hidden />
      {n.toLocaleString("ko-KR")}
    </span>
  );
}

/** 값 하나: 별로 파는 것이면 별, 아니면 꽃잎 */
export function Price({ feathers, stars, className = "" }: { feathers: number; stars: number; className?: string }) {
  return stars ? <Stars n={stars} className={className} /> : <Petals n={feathers} className={className} />;
}

/** 꽃잎 수: 블라썸 공용 재화. 숫자는 표 숫자(tnum). */
export function Petals({ n, className = "" }: { n: number; className?: string }) {
  return (
    <span className={`tnum inline-flex items-center gap-1 ${className}`}>
      <Blossom className="size-[1em] text-dim" strokeWidth={1.8} aria-hidden />
      {n.toLocaleString("ko-KR")}
    </span>
  );
}
