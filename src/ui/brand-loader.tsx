import { StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";

const CYCLE_MS = 3800;
export const LANDING_SPLASH_MIN_MS = Math.round(CYCLE_MS * 0.62);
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
        <svg x="64" y="64" width="272" height="272" viewBox="130 502 200 199" overflow="visible">
          <path d="M257.36,647.91c-10.6,5.34-22.67,5.67-32.88-.21-1.81-1.05-3.55-2.21-5.04-3.66l-5.48-5.34c-3.17-3.1-7.39-4.67-11.82-4.51-7.38.26-13.92,4.76-17.67,11.02-3.95,6.6-3.58,14.86.75,21.18,2.3,3.36,4.89,6.22,7.88,8.98,8.57,7.89,18.91,13.26,30.3,15.84,12.97,2.94,27.13,2.24,40.05-.85,5.02-1.21,9.83-2.6,14.5-4.88,8.27-4.04,15.84-9.17,22.68-15.29,14.96-13.38,25.59-32.2,28.33-52.15,2.08-15.07.59-30.33-4.23-44.77q-4.33-12.99-11.7-24.47c-2.39-3.71-4.77-7.15-7.54-10.58-9.31-11.54-20.45-21.01-33.96-27.35-9.19-4.31-18.79-7.16-28.9-8.33-18.71-2.17-37.77.56-54.75,8.72-20.84,10-36.82,26.48-47.44,46.88-1.46,2.81-2.67,5.49-3.9,8.43-3.6,8.58-5.86,17.5-6.35,26.85l-.16,17.52v27.6s.01,11.54.01,11.54v11.76s.1,17.4.1,17.4c.01,2.32.6,4.59,1.43,6.74,3.89,10.04,14.26,16.35,25.01,15.05,8.67-1.05,16.15-6.75,19.43-14.79.97-2.36,1.54-4.84,1.54-7.45l.1-80.13c0-5.22,1.43-10.22,3.3-14.99,5.91-15.09,18.28-27.29,33.64-32.55,7.75-2.66,15.8-3.49,23.89-2.13,11.44,1.92,21.83,7.26,29.98,15.48,13.11,13.2,18.88,31.31,14.92,49.61-.77,3.56-1.9,6.75-3.42,10.1C275.36,634.34,267.44,642.83,257.36,647.91ZM257.77,603.92c0-15.16-12.29-27.45-27.46-27.45s-27.45,12.29-27.45,27.45,12.29,27.45,27.45,27.45S257.77,619.08,257.77,603.92Z" />
          <path d="M257.36,647.91c10.08-5.08,18-13.57,22.6-23.73,1.52-3.35,2.65-6.54,3.42-10.1,3.96-18.3-1.81-36.41-14.92-49.61-8.15-8.22-18.54-13.56-29.98-15.48-8.09-1.36-16.14-.53-23.89,2.13-15.36,5.26-27.73,17.46-33.64,32.55-1.87,4.77-3.3,9.77-3.3,14.99l-.1,80.13c0,2.61-.57,5.09-1.54,7.45-3.28,8.04-10.76,13.74-19.43,14.79-10.75,1.3-21.12-5.01-25.01-15.05-.83-2.15-1.42-4.42-1.43-6.74l-.1-17.4v-11.76s0-11.54,0-11.54v-27.6s.15-17.52.15-17.52c.49-9.35,2.75-18.27,6.35-26.85,1.23-2.94,2.44-5.62,3.9-8.43,10.62-20.4,26.6-36.88,47.44-46.88,16.98-8.16,36.04-10.89,54.75-8.72,10.11,1.17,19.71,4.02,28.9,8.33,13.51,6.34,24.65,15.81,33.96,27.35,2.77,3.43,5.15,6.87,7.54,10.58q7.38,11.48,11.7,24.47c4.82,14.44,6.31,29.7,4.23,44.77-2.74,19.95-13.37,38.77-28.33,52.15-6.84,6.12-14.41,11.25-22.68,15.29-4.67,2.28-9.48,3.67-14.5,4.88-12.92,3.09-27.08,3.79-40.05.85-11.39-2.58-21.73-7.95-30.3-15.84-2.99-2.76-5.58-5.62-7.88-8.98-4.33-6.32-4.7-14.58-.75-21.18,3.75-6.26,10.29-10.76,17.67-11.02,4.43-.16,8.65,1.41,11.82,4.51l5.48,5.34c1.49,1.45,3.23,2.61,5.04,3.66C234.69,653.58,246.76,653.25,257.36,647.91Z" />
          <circle cx="230.31" cy="603.92" r="27.45"/>
        </svg>
      </g>
    </svg>
  </div>
</body>
</html>`;

export function BrandLoader() {
  return <View accessibilityRole="progressbar" accessibilityLabel="Loading Petrozz" style={s.overlay}>
    <StatusBar style="light" />
    <WebView accessibilityLabel="Petrozz loading animation" originWhitelist={["*"]} source={{ html: BRAND_LOADER_HTML }}
      scrollEnabled={false} bounces={false} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      style={s.webView} />
  </View>;
}

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 1000, backgroundColor: "#1a1c29" },
  webView: { flex: 1, backgroundColor: "#1a1c29" },
});