import { StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";

const CYCLE_MS = 3800;
export const LANDING_SPLASH_MIN_MS = Math.round(CYCLE_MS * 0.62);
const MARK_PATH = "M673.08,685.52c27.07-13.63,48.36-36.45,60.72-63.74,4.09-9.02,7.11-17.6,9.18-27.16,10.65-49.17-4.88-97.83-40.09-133.31-21.91-22.07-49.81-36.43-80.57-41.59-21.72-3.64-43.37-1.41-64.18,5.73-41.26,14.15-74.52,46.92-90.4,87.46-5.02,12.82-8.86,26.26-8.88,40.28l-.25,215.32c0,7-1.55,13.66-4.13,20-8.83,21.61-28.92,36.94-52.22,39.75-28.88,3.48-56.74-13.47-67.19-40.45-2.23-5.76-3.82-11.88-3.86-18.1l-.26-46.76v-31.59s-.02-31.01-.02-31.01v-74.18s.43-47.06.43-47.06c1.29-25.13,7.37-49.1,17.04-72.17,3.31-7.89,6.55-15.1,10.48-22.64,28.54-54.82,71.48-99.08,127.47-125.96,45.63-21.91,96.85-29.26,147.13-23.43,27.15,3.14,52.96,10.8,77.65,22.39,36.28,17.03,66.23,42.47,91.25,73.49,7.42,9.21,13.83,18.45,20.25,28.43,13.22,20.56,23.68,42.47,31.45,65.76,12.94,38.78,16.94,79.8,11.37,120.28-7.37,53.62-35.92,104.19-76.12,140.13-18.39,16.45-38.72,30.24-60.95,41.09-12.54,6.12-25.48,9.87-38.96,13.1-34.71,8.33-72.78,10.2-107.61,2.3-30.61-6.94-58.41-21.36-81.43-42.56-8.05-7.41-14.99-15.1-21.18-24.13-11.63-16.98-12.64-39.19-2.02-56.91,10.08-16.82,27.66-28.92,47.49-29.62,11.91-.42,23.24,3.81,31.77,12.12l14.71,14.35c4,3.91,8.69,7.03,13.55,9.83,27.43,15.82,59.88,14.91,88.36.56Z";

const BRAND_LOADER_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <style>
    html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #1a1c29; }
    body { display: flex; align-items: center; justify-content: center; }
    .liquid-loader { display: flex; width: 100%; height: 100%; align-items: center; justify-content: center; background: #1a1c29; color: #ec2027; }
    .liquid-symbol { width: min(58vw, 230px); height: auto; overflow: visible; color: #ec2027; }
    .liquid-orbit { fill: none; stroke: currentColor; stroke-width: 5.5; stroke-linecap: round; transform-origin: 200px 200px; stroke-dasharray: 1 527; animation: liquid-orbit 3.8s cubic-bezier(0.33, 0, 0.18, 1) infinite; }
    .liquid-drop { fill: currentColor; transform-origin: 200px 200px; animation: liquid-drop 3.8s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    .liquid-impact { fill: none; stroke: currentColor; stroke-width: 2.2; transform-origin: 200px 200px; animation: liquid-impact 3.8s ease-out infinite; }
    .liquid-mark { fill: currentColor; transform-origin: 200px 200px; animation: liquid-mark 3.8s ease-in-out infinite; }
    @keyframes liquid-orbit {
      0% { opacity: 0; transform: rotate(-115deg); stroke-dasharray: 1 527; }
      9% { opacity: 1; }
      31% { opacity: 1; transform: rotate(72deg); stroke-dasharray: 216 527; }
      43% { opacity: 1; transform: rotate(162deg); stroke-dasharray: 116 527; }
      51%, 100% { opacity: 0; transform: rotate(225deg); stroke-dasharray: 1 527; }
    }
    @keyframes liquid-drop {
      0%, 8% { opacity: 0; transform: translateY(-118px) scale(0.55); }
      12% { opacity: 1; }
      26% { opacity: 1; transform: translateY(-34px) scale(0.88, 1.1); }
      39% { opacity: 1; transform: translateY(18px) scale(1.18, 0.68); }
      45% { opacity: 1; transform: translateY(0) scale(0.88, 1.13); }
      51%, 100% { opacity: 0; transform: translateY(0) scale(0.65); }
    }
    @keyframes liquid-impact {
      0%, 39% { opacity: 0; transform: scale(0.3); }
      46% { opacity: 0.5; transform: scale(0.65); }
      65%, 100% { opacity: 0; transform: scale(1.65); }
    }
    @keyframes liquid-mark {
      0%, 44% { opacity: 0; transform: scale(0.94); }
      53% { opacity: 1; transform: scale(1.015); }
      62%, 82% { opacity: 1; transform: scale(1); }
      93%, 100% { opacity: 0; transform: scale(0.98); }
    }
    @media (prefers-reduced-motion: reduce) {
      .liquid-orbit, .liquid-impact, .liquid-drop { display: none; }
      .liquid-mark { animation: none; opacity: 1; }
    }
  </style>
</head>
<body>
  <div class="liquid-loader" role="status" aria-label="Loading">
    <svg class="liquid-symbol" viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <clipPath id="liquid-mask">
          <circle cx="200" cy="200" r="0">
            <animate attributeName="r" values="0;0;0;145;160;160;0" keyTimes="0;.43;.46;.57;.66;.87;1" dur="3.8s" repeatCount="indefinite" />
          </circle>
        </clipPath>
      </defs>
      <circle class="liquid-orbit" cx="200" cy="200" r="84" />
      <ellipse class="liquid-drop" cx="200" cy="174" rx="11" ry="13" />
      <circle class="liquid-impact" cx="200" cy="200" r="64" />
      <g class="liquid-mark" clip-path="url(#liquid-mask)">
        <svg x="64" y="57" width="272" height="286" viewBox="260 255 690 690" overflow="visible">
          <path d="${MARK_PATH}" />
          <circle cx="600" cy="555" r="55" />
        </svg>
      </g>
    </svg>
  </div>
</body>
</html>`;

export function BrandLoader() {
  return <View accessibilityRole="progressbar" accessibilityLabel="Loading Pettroz" style={s.overlay}>
    <StatusBar style="light" />
    <WebView accessibilityLabel="Pettroz loading animation" originWhitelist={["*"]} source={{ html: BRAND_LOADER_HTML }}
      scrollEnabled={false} bounces={false} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      style={s.webView} />
  </View>;
}

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 1000, backgroundColor: "#1a1c29" },
  webView: { flex: 1, backgroundColor: "#1a1c29" },
});