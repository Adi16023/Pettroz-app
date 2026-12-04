import type { ImageSourcePropType } from "react-native";

/** Oil-company marks shipped with the app — same set as web `FUEL_BRANDS`. */
const BRAND_IMAGES: Record<string, ImageSourcePropType> = {
  iocl: require("../../assets/brands/iocl.png"),
  bpcl: require("../../assets/brands/bpcl.png"),
  hpcl: require("../../assets/brands/hpcl.png"),
  nayara: require("../../assets/brands/nayara.jpg"),
  "jio-bp": require("../../assets/brands/jio-bp.webp"),
  shell: require("../../assets/brands/shell.png"),
  reliance: require("../../assets/brands/reliance.png"),
  mrpl: require("../../assets/brands/mrpl.jpg"),
};

export function brandLogoSource(brand?: string | null): ImageSourcePropType | null {
  if (!brand) return null;
  return BRAND_IMAGES[brand] ?? null;
}
