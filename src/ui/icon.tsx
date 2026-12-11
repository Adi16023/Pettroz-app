import {
  Remix,
  type IconComponent,
  Sunrise, Sun, Sunset, Moon, MoonStar, CloudSun, Star, Clock, Cog,
} from "./icons";

export * from "./icons";

/**
 * Semantic names → Remix components (same glyphs as web `@remixicon/react`).
 * Icons come from `@mal-icons/react-native` named modules — not hand-pasted SVG paths.
 */
const icons = {
  "layout-dashboard": Remix.RiDashboardFill,
  "layout-grid": Remix.RiLayoutGridFill,
  more: Remix.RiMoreFill,
  "calendar-days": Remix.RiCalendarFill,
  "clipboard-list": Remix.RiClipboardFill,
  "timer-outline": Remix.RiTimerFill,
  timer: Remix.RiTimerFill,
  fuel: Remix.RiGasStationFill,
  "receipt-outline": Remix.RiBillFill,
  bill: Remix.RiReceiptLine,
  ruler: Remix.RiRulerFill,
  droplets: Remix.RiDropFill,
  droplet: Remix.RiDropFill,
  oil: Remix.RiOilLine,
  package: Remix.RiBox3Fill,
  "package-check": Remix.RiCheckboxCircleFill,
  boxes: Remix.RiBox3Fill,
  "book-open": Remix.RiBookOpenFill,
  users: Remix.RiTeamFill,
  "contact-round": Remix.RiContactsFill,
  "user-check": Remix.RiUserFollowFill,
  store: Remix.RiStoreFill,
  truck: Remix.RiTruckFill,
  cash: Remix.RiCashFill,
  "cash-outline": Remix.RiMoneyRupeeCircleFill,
  banknote: Remix.RiMoneyRupeeCircleFill,
  coins: Remix.RiCoinFill,
  landmark: Remix.RiBankFill,
  "wallet-outline": Remix.RiWalletFill,
  wallet: Remix.RiWalletFill,
  "download-outline": Remix.RiDownload2Fill,
  "scroll-text": Remix.RiFileList3Fill,
  ticket: Remix.RiCouponFill,
  "settings-outline": Remix.RiSettings4Fill,
  "life-buoy": Remix.RiLifebuoyFill,
  "map-pin": Remix.RiMapPinFill,
  scale: Remix.RiScales3Fill,
  "shopping-bag": Remix.RiShoppingBagFill,
  "shopping-cart": Remix.RiShoppingCartFill,
  "trending-up-outline": Remix.RiArrowUpLine,
  "arrow-down-outline": Remix.RiDownloadLine,
  "arrow-up-outline": Remix.RiUploadLine,
  "business-outline": Remix.RiBuildingFill,
  building: Remix.RiBuildingFill,
  "grid-outline": Remix.RiDashboardFill,
  "apps-outline": Remix.RiLayoutGridFill,
  "today-outline": Remix.RiCalendarFill,
  "water-outline": Remix.RiDropFill,
  "basket-outline": Remix.RiShoppingBagFill,
  "people-outline": Remix.RiTeamFill,
  "card-outline": Remix.RiBankCardFill,
  "cart-outline": Remix.RiShoppingCartFill,
  "document-text-outline": Remix.RiFileTextFill,
  "file-spreadsheet": Remix.RiFileExcelFill,
  "person-outline": Remix.RiUser3Fill,
  "calendar-outline": Remix.RiCalendarFill,
  "call-outline": Remix.RiPhoneFill,
  "pricetag-outline": Remix.RiPriceTag3Fill,
  "help-buoy-outline": Remix.RiLifebuoyFill,
  "shield-checkmark-outline": Remix.RiShieldCheckFill,
  "speedometer-outline": Remix.RiDashboardFill,
  gauge: Remix.RiDashboardFill,
  "activity-outline": Remix.RiPulseFill,
  "analytics-outline": Remix.RiLineChartFill,
  "arrow-forward": Remix.RiArrowRightLine,
  "arrow-down": Remix.RiArrowDownLine,
  "arrow-up": Remix.RiArrowUpLine,
  "alert-circle": Remix.RiAlertFill,
  "warning-outline": Remix.RiAlertFill,
  "information-circle-outline": Remix.RiInformationFill,
  "chevron-back": Remix.RiArrowLeftSLine,
  "chevron-forward": Remix.RiArrowRightSLine,
  "chevron-down": Remix.RiArrowDownSLine,
  "checkmark-circle": Remix.RiCheckboxCircleFill,
  "checkmark-done-outline": Remix.RiCheckDoubleFill,
  "file-tray-outline": Remix.RiInbox2Fill,
  "lock-closed-outline": Remix.RiLockFill,
  "eye-off-outline": Remix.RiEyeOffFill,
  "eye-outline": Remix.RiEyeFill,
  "mail-outline": Remix.RiMailFill,
  "briefcase-outline": Remix.RiBriefcaseFill,
  "notifications-outline": Remix.RiNotificationFill,
  "log-out-outline": Remix.RiLogoutBoxRLine,
  close: Remix.RiCloseLine,
  trash: Remix.RiDeleteBinLine,
  delete: Remix.RiDeleteBinLine,
  cup: Remix.RiCupFill,
  sun: Sun,
  sunrise: Sunrise,
  sunset: Sunset,
  moon: Moon,
  "moon-star": MoonStar,
  cloudy: CloudSun,
  star: Star,
  time: Clock,
  settings: Cog,
  search: Remix.RiSearchLine,
  filter: Remix.RiFilterLine,
  pencil: Remix.RiPencilFill,
} as const satisfies Record<string, IconComponent>;

export type IconName = keyof typeof icons;

export function Icon({
  name,
  size = 24,
  color = "currentColor",
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const Glyph = icons[name];
  return <Glyph size={size} color={color} />;
}

/** Web-aligned shift type mark (see Petroz `shiftTypeMark` / `styleFromName`). */
export function shiftTypeMark(label: string): { icon: IconComponent; chip: string; tint: string } {
  const name = label.toLowerCase();
  if (name.includes("early morning")) return { icon: Sunrise, chip: "#fef3c7", tint: "#d97706" };
  if (name.includes("late evening")) return { icon: MoonStar, chip: "#ede9fe", tint: "#7c3aed" };
  if (name.includes("night")) return { icon: Moon, chip: "#e0e7ff", tint: "#4338ca" };
  if (name.includes("evening")) return { icon: Sunset, chip: "#ffedd5", tint: "#ea580c" };
  if (name.includes("afternoon")) return { icon: CloudSun, chip: "#e0f2fe", tint: "#0284c7" };
  if (name.includes("extra")) return { icon: Star, chip: "#fce7f3", tint: "#db2777" };
  if (name.includes("special")) return { icon: Cog, chip: "#f1f5f9", tint: "#475569" };
  if (name.includes("morning")) return { icon: Sun, chip: "#fef9c3", tint: "#ca8a04" };
  return { icon: Clock, chip: "#f1f5f9", tint: "#475569" };
}
