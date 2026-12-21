import React, { createElement, useMemo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import type { Fence } from "../core/geo";
import { GOOGLE_MAPS_KEY, MAP_STYLE_URL } from "../core/map-config";
import { colors } from "./theme";
import { mapHtml, type MapMarker, type MapSpec } from "./osm-map-html";

/** Map view (MapLibre + OpenFreeMap in a WebView, Google Maps fallback): a fence circle plus coloured pins. */
export function OsmMap({ fence, markers, height = 260 }: { fence: Fence | null; markers: MapMarker[]; height?: number }) {
  const spec = JSON.stringify({ styleUrl: MAP_STYLE_URL, googleKey: GOOGLE_MAPS_KEY, fence, markers, fenceColor: colors.primary });
  const html = useMemo(() => mapHtml(JSON.parse(spec) as MapSpec), [spec]);
  return <View style={[s.box, { height }]}>
    {Platform.OS === "web"
      ? createElement("iframe", { srcDoc: html, style: { border: 0, width: "100%", height: "100%" }, title: "Map" })
      : <WebView key={html.length} originWhitelist={["*"]} source={{ html, baseUrl: "https://localhost" }} style={s.web}
        javaScriptEnabled domStorageEnabled scrollEnabled={false} nestedScrollEnabled setSupportMultipleWindows={false} />}
  </View>;
}

const s = StyleSheet.create({
  box: { borderRadius: 14, overflow: "hidden", backgroundColor: colors.subtle, borderWidth: 1, borderColor: colors.border },
  web: { flex: 1, backgroundColor: "transparent" },
});
