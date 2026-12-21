import { describe, expect, it } from "vitest";
import { mapHtml } from "./osm-map-html";

const base = { tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", fenceColor: "#0058f0" };

describe("mapHtml", () => {
  it("embeds the tile url, fence and attribution", () => {
    const html = mapHtml({ ...base, fence: { lat: 17.385, lng: 78.4867, radius: 100 }, markers: [{ lat: 17.385, lng: 78.4867, label: "Pump", color: "#0058f0" }] });
    expect(html).toContain("tile.openstreetmap.org");
    expect(html).toContain("OpenStreetMap");
    expect(html).toContain('"radius":100');
  });

  it("cannot be broken out of the script tag by a label", () => {
    const html = mapHtml({ ...base, fence: null, markers: [{ lat: 1, lng: 2, label: "</script><script>alert(1)</script>", color: "#000" }] });
    expect(html).not.toContain("</script><script>alert");
  });
});
