import type { Fence, GeoPoint } from "../core/geo";
import { MAP_ATTRIBUTION } from "../core/map-config";

export interface MapMarker extends GeoPoint { label: string; color: string }
export interface MapSpec { tileUrl: string; fence: Fence | null; markers: MapMarker[]; fenceColor: string }

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const CSS_SRI = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
const JS_SRI = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";

/** JSON that is safe to embed inside a <script> tag. */
const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");

export function mapHtml(spec: MapSpec): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="${LEAFLET_CSS}" integrity="${CSS_SRI}" crossorigin="">
<style>html,body,#map{height:100%;margin:0;background:#eef0f4}.pin{width:16px;height:16px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.25),0 2px 6px rgba(0,0,0,.3)}.leaflet-control-attribution{font-size:10px}#err{display:none;font:14px sans-serif;color:#555;padding:24px;text-align:center}</style>
</head><body><div id="map"></div><div id="err">Map could not load. Check your internet connection.</div>
<script src="${LEAFLET_JS}" integrity="${JS_SRI}" crossorigin=""></script>
<script>
(function () {
  var spec = ${safeJson(spec)};
  if (!window.L) { document.getElementById("map").style.display = "none"; document.getElementById("err").style.display = "block"; return; }
  var map = L.map("map", { zoomControl: true, attributionControl: true });
  map.setView([20.5937, 78.9629], 4);
  L.tileLayer(spec.tileUrl, { maxZoom: 19, attribution: ${safeJson(MAP_ATTRIBUTION)} }).addTo(map);
  var bounds = [];
  if (spec.fence) {
    var c = L.circle([spec.fence.lat, spec.fence.lng], { radius: spec.fence.radius, color: spec.fenceColor, weight: 2, fillColor: spec.fenceColor, fillOpacity: 0.12 }).addTo(map);
    bounds.push(c.getBounds());
  }
  spec.markers.forEach(function (m) {
    var icon = L.divIcon({ className: "", html: '<div class="pin" style="background:' + m.color + '"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });
    var mk = L.marker([m.lat, m.lng], { icon: icon }).addTo(map);
    mk.bindTooltip(m.label, { direction: "top", offset: [0, -8] });
    bounds.push(L.latLngBounds([m.lat, m.lng], [m.lat, m.lng]));
  });
  if (bounds.length) {
    var all = bounds[0];
    for (var i = 1; i < bounds.length; i++) all = all.extend(bounds[i]);
    map.fitBounds(all, { padding: [28, 28], maxZoom: 18 });
  }
})();
</script></body></html>`;
}
