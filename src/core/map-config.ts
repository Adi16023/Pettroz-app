/**
 * Tile source. Defaults to OpenStreetMap's public server, which is for light use only.
 * For production set EXPO_PUBLIC_MAP_TILE_URL to a hosted provider's template, e.g.
 * https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=YOUR_KEY
 */
export const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const MAP_TILE_URL = process.env.EXPO_PUBLIC_MAP_TILE_URL || OSM_TILES;
export const MAP_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
