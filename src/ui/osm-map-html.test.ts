import { describe, expect, it } from "vitest";
import { mapHtml } from "./osm-map-html";

const base = { styleUrl: "https://tiles.openfreemap.org/styles/liberty", googleKey: "", fenceColor: "#0058f0" };

describe("mapHtml", () => {
  it("embeds the style url, fence and MapLibre", () => {
    const html = mapHtml({ ...base, fence: { lat: 17.385, lng: 78.4867, radius: 100 }, markers: [{ lat: 17.385, lng: 78.4867, label: "Pump", color: "#0058f0" }] });
    expect(html).toContain("tiles.openfreemap.org/styles/liberty");
    expect(html).toContain("maplibre-gl");
    expect(html).toContain('"radius":100');
  });

  it("includes the Google fallback only through the key", () => {
    const html = mapHtml({ ...base, googleKey: "KEY123", fence: null, markers: [] });
    expect(html).toContain('"googleKey":"KEY123"');
    expect(html).toContain("maps.googleapis.com/maps/api/js");
  });

  it("cannot be broken out of the script tag by a label", () => {
    const html = mapHtml({ ...base, fence: null, markers: [{ lat: 1, lng: 2, label: "</script><script>alert(1)</script>", color: "#000" }] });
    expect(html).not.toContain("</script><script>alert");
  });
});
