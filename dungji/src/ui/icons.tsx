// 선 아이콘: 콘솔과 같은 lucide(같은 판), 같은 굵기. 색은 글자색을 따른다.

import {
  Album,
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
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  DoorOpen,
  Droplet,
  Feather,
  Fish,
  House,
  Leaf,
  Lock,
  LogOut,
  type LucideIcon,
  MessageSquare,
  Mic,
  MicOff,
  Pencil,
  Phone,
  PhoneOff,
  Plus,
  ReceiptText,
  RotateCcw,
  RotateCw,
  Search,
  ShoppingBag,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  feather: Feather,
  upLeft: ArrowUpLeft,
  upRight: ArrowUpRight,
  downLeft: ArrowDownLeft,
  downRight: ArrowDownRight,
  phone: Phone,
  hangup: PhoneOff,
  mic: Mic,
  micOff: MicOff,
  gear: SlidersHorizontal,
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
};

export function Icon({ name, className = "size-5", title, strong }: { name: string; className?: string; title?: string; strong?: boolean }) {
  const C = ICONS[name] ?? Sparkles;
  return title ? (
    <C className={className} strokeWidth={strong ? 2.1 : 1.8} role="img" aria-label={title} />
  ) : (
    <C className={className} strokeWidth={strong ? 2.1 : 1.8} aria-hidden />
  );
}

/** 별 수: 사람마다 돈으로 사는 재화. 깃털과 같은 모양, 다른 표시. */
export function Stars({ n, className = "" }: { n: number; className?: string }) {
  return (
    <span className={`tnum inline-flex items-center gap-1 ${className}`}>
      <Star className="size-[1em] text-[#D9A520]" strokeWidth={1.9} aria-hidden />
      {n.toLocaleString("ko-KR")}
    </span>
  );
}

/** 값 하나: 별로 파는 것이면 별, 아니면 깃털 */
export function Price({ feathers, stars, className = "" }: { feathers: number; stars: number; className?: string }) {
  return stars ? <Stars n={stars} className={className} /> : <Feathers n={feathers} className={className} />;
}

/** 깃털 수: 둥지의 돈. 숫자는 표 숫자(tnum). */
export function Feathers({ n, className = "" }: { n: number; className?: string }) {
  return (
    <span className={`tnum inline-flex items-center gap-1 ${className}`}>
      <Feather className="size-[1em] text-dim" strokeWidth={1.8} aria-hidden />
      {n.toLocaleString("ko-KR")}
    </span>
  );
}
