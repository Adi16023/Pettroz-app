import type { Fence, GeoPoint } from "../core/geo";

export interface MapMarker extends GeoPoint { label: string; color: string }
export interface MapSpec { styleUrl: string; googleKey: string; fence: Fence | null; markers: MapMarker[]; fenceColor: string }

const ML_VERSION = "5.24.2";
const ML_CSS = `https://unpkg.com/maplibre-gl@${ML_VERSION}/dist/maplibre-gl.css`;
const ML_JS = `https://unpkg.com/maplibre-gl@${ML_VERSION}/dist/maplibre-gl.js`;
const CSS_SRI = "sha256-qx5w1Z7EBGW65+cDDaLzzPKBM/1QLmK9WY7vut/XpzI=";
const JS_SRI = "sha256-6ZgdNFWrBbxJPxG37BYUjURFM1ci3B9I7/uKvM+Jbbk=";

/** JSON that is safe to embed inside a <script> tag. */
const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");

/**
 * A self-contained page: MapLibre + OpenFreeMap first; if the style or tiles fail to load
 * (or WebGL is missing), the same fence and pins are drawn with Google Maps instead.
 * `document.body.dataset.engine` reports which one is showing: maplibre | google | none.
 */
export function mapHtml(spec: MapSpec): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="${ML_CSS}" integrity="${CSS_SRI}" crossorigin="">
<style>html,body,#map{height:100%;margin:0;background:#eef0f4}.pin{width:16px;height:16px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.25),0 2px 6px rgba(0,0,0,.3);cursor:pointer}#err{display:none;font:14px sans-serif;color:#555;padding:24px;text-align:center}</style>
</head><body data-engine="loading"><div id="map"></div><div id="err">Map unavailable right now. Check-in still works.</div>
<script src="${ML_JS}" integrity="${JS_SRI}" crossorigin=""></script>
<script>
(function () {
  var spec = ${safeJson(spec)};
  var settled = false, fellBack = false, mlMap = null, timer = null;
  var body = document.body, mapEl = document.getElementById("map");

  function fail() {
    body.dataset.engine = "none";
    mapEl.style.display = "none";
    document.getElementById("err").style.display = "block";
  }

  function circleRing(lat, lng, meters) {
    var pts = [], d = meters / 6371008.8, la = lat * Math.PI / 180, lo = lng * Math.PI / 180;
    for (var i = 0; i <= 72; i++) {
      var b = (i % 72) * 2 * Math.PI / 72;
      var la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
      var lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
      pts.push([lo2 * 180 / Math.PI, la2 * 180 / Math.PI]);
    }
    return pts;
  }

  function drawMapLibre() {
    try {
      mlMap = new maplibregl.Map({ container: "map", style: spec.styleUrl, center: [78.9629, 20.5937], zoom: 4, attributionControl: { compact: true } });
    } catch (e) { return fallback(); }
    mlMap.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    timer = setTimeout(fallback, 12000);
    mlMap.on("error", function () { if (!settled) fallback(); });
    mlMap.on("load", function () {
      var all = new maplibregl.LngLatBounds();
      if (spec.fence) {
        var ring = circleRing(spec.fence.lat, spec.fence.lng, spec.fence.radius);
        mlMap.addSource("fence", { type: "geojson", data: { type: "Feature", geometry: { type: "Polygon", coordinates: [ring] } } });
        mlMap.addLayer({ id: "fence-fill", type: "fill", source: "fence", paint: { "fill-color": spec.fenceColor, "fill-opacity": 0.12 } });
        mlMap.addLayer({ id: "fence-line", type: "line", source: "fence", paint: { "line-color": spec.fenceColor, "line-width": 2 } });
        ring.forEach(function (p) { all.extend(p); });
      }
      spec.markers.forEach(function (m) {
        var el = document.createElement("div");
        el.className = "pin"; el.style.background = m.color; el.title = m.label;
        new maplibregl.Marker({ element: el }).setLngLat([m.lng, m.lat])
          .setPopup(new maplibregl.Popup({ offset: 12, closeButton: false }).setText(m.label)).addTo(mlMap);
        all.extend([m.lng, m.lat]);
      });
      if (!all.isEmpty()) mlMap.fitBounds(all, { padding: 36, maxZoom: 18, duration: 0 });
    });
    mlMap.once("idle", function () {
      settled = true; clearTimeout(timer); body.dataset.engine = "maplibre";
    });
  }

  function fallback() {
    if (settled || fellBack) return;
    fellBack = true; clearTimeout(timer);
    try { if (mlMap) mlMap.remove(); } catch (e) {}
    if (!spec.googleKey) return fail();
    window.gm_authFailure = fail;
    window.__drawGoogle = drawGoogle;
    var s = document.createElement("script");
    s.src = "https://maps.googleapis.com/maps/api/js?v=weekly&callback=__drawGoogle&key=" + encodeURIComponent(spec.googleKey);
    s.onerror = fail;
    document.head.appendChild(s);
  }

  function drawGoogle() {
    try {
      mapEl.innerHTML = "";
      var map = new google.maps.Map(mapEl, { center: { lat: 20.5937, lng: 78.9629 }, zoom: 4, streetViewControl: false, mapTypeControl: false, fullscreenControl: false });
      var bounds = new google.maps.LatLngBounds();
      if (spec.fence) {
        var c = new google.maps.Circle({ map: map, center: { lat: spec.fence.lat, lng: spec.fence.lng }, radius: spec.fence.radius, strokeColor: spec.fenceColor, strokeWeight: 2, fillColor: spec.fenceColor, fillOpacity: 0.12 });
        bounds.union(c.getBounds());
      }
      spec.markers.forEach(function (m) {
        new google.maps.Marker({ map: map, position: { lat: m.lat, lng: m.lng }, title: m.label,
          icon: { path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: m.color, fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 3 } });
        bounds.extend({ lat: m.lat, lng: m.lng });
      });
      if (!bounds.isEmpty()) map.fitBounds(bounds, 36);
      body.dataset.engine = "google";
    } catch (e) { fail(); }
  }

  if (!window.maplibregl) { fallback(); } else { drawMapLibre(); }
})();
</script></body></html>`;
}
