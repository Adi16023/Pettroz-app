import {
  Activity, ArrowDown, ArrowRight, ArrowUp, Banknote, Bell, BookOpen, BriefcaseBusiness,
  Building2, CalendarDays, ChartNoAxesCombined, CheckCheck, CircleAlert, CircleCheck,
  ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Coins, ContactRound, CreditCard,
  Download, Droplets, Eye, EyeOff, FileSpreadsheet, FileText, Fuel, Gauge, Grid2x2,
  Inbox, Info, Landmark, LayoutDashboard, LifeBuoy, LockKeyhole, LogOut, Mail,
  MoreHorizontal, Package, Phone, ReceiptText, ScrollText, Settings, ShieldCheck,
  ShoppingBasket, ShoppingCart, Store, Tag, Ticket, Timer, TrendingUp, TriangleAlert,
  Truck, UserCheck, UserRound, Users, UsersRound, Wallet, X,
} from "lucide-react-native";
import type { SvgProps } from "react-native-svg";

const icons = {
  "layout-dashboard": LayoutDashboard,
  "file-spreadsheet": FileSpreadsheet,
  "clipboard-list": ClipboardList,
  fuel: Fuel,
  gauge: Gauge,
  droplets: Droplets,
  package: Package,
  "book-open": BookOpen,
  users: Users,
  "contact-round": ContactRound,
  "user-check": UserCheck,
  store: Store,
  truck: Truck,
  coins: Coins,
  banknote: Banknote,
  landmark: Landmark,
  "scroll-text": ScrollText,
  ticket: Ticket,
  "life-buoy": LifeBuoy,
  "grid-outline": Grid2x2,
  "apps-outline": MoreHorizontal,
  "today-outline": CalendarDays,
  "timer-outline": Timer,
  "receipt-outline": ReceiptText,
  "water-outline": Droplets,
  "analytics-outline": ChartNoAxesCombined,
  "basket-outline": ShoppingBasket,
  "people-outline": UsersRound,
  "wallet-outline": Wallet,
  "card-outline": CreditCard,
  "cash-outline": Banknote,
  "business-outline": Building2,
  "cart-outline": ShoppingCart,
  "trending-up-outline": TrendingUp,
  "document-text-outline": FileText,
  "person-outline": UserRound,
  "calendar-outline": CalendarDays,
  "call-outline": Phone,
  "pricetag-outline": Tag,
  "settings-outline": Settings,
  "help-buoy-outline": LifeBuoy,
  "shield-checkmark-outline": ShieldCheck,
  "download-outline": Download,
  "arrow-down-outline": ArrowDown,
  "arrow-up-outline": ArrowUp,
  "arrow-forward": ArrowRight,
  "alert-circle": CircleAlert,
  "warning-outline": TriangleAlert,
  "information-circle-outline": Info,
  "chevron-back": ChevronLeft,
  "chevron-forward": ChevronRight,
  "chevron-down": ChevronDown,
  "checkmark-circle": CircleCheck,
  "checkmark-done-outline": CheckCheck,
  "file-tray-outline": Inbox,
  "lock-closed-outline": LockKeyhole,
  "eye-off-outline": EyeOff,
  "eye-outline": Eye,
  "mail-outline": Mail,
  "briefcase-outline": BriefcaseBusiness,
  "notifications-outline": Bell,
  "log-out-outline": LogOut,
  "close": X,
  "speedometer-outline": Gauge,
  "activity-outline": Activity,
} as const;

export type IconName = keyof typeof icons;
export type IconProps = Omit<SvgProps, "color"> & {
  name: IconName;
  size?: number;
  color?: string;
};

export function Icon({ name, size = 24, color = "currentColor", ...props }: IconProps) {
  const LucideIcon = icons[name];
  return <LucideIcon size={size} color={color} strokeWidth={2} accessible={false} {...props} />;
}
