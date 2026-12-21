/**
 * Map sources. The map is drawn by MapLibre GL JS using OpenFreeMap's free vector tiles
 * (OpenStreetMap data, no key). If that fails to load, the map falls back to Google Maps
 * (Maps JavaScript API) when a key is set.
 *
 *   EXPO_PUBLIC_MAP_STYLE_URL   any MapLibre style URL (e.g. a Stadia or MapTiler vector style with its key)
 *   EXPO_PUBLIC_GOOGLE_MAPS_KEY Google Maps JavaScript API key for the fallback (optional)
 */
export const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
export const MAP_STYLE_URL = process.env.EXPO_PUBLIC_MAP_STYLE_URL || OPENFREEMAP_STYLE;
export const GOOGLE_MAPS_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_KEY || "";
