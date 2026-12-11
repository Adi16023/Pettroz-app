# Pettroz mobile

Native React Native + Expo client for the existing Petroz backend. Android and
iOS share the same accounts, outlet data, API contracts and permission model.
The existing web application and backend are not modified.

The UI follows the operational web app's Inter typography, `#f4f1ee` canvas,
`#333333` text, `#e63425` primary and `#1a1c29` secondary palette. Shared native
controls use the web app's compact corners and neutral tabs, with mobile-sized
touch targets. Inter is bundled locally and loaded before screens render.

## Run

```sh
npm install
npm start
```

Open the QR code in a matching Expo Go version, or launch an installed development
build. Use your existing account; no demo login or generated business data is
included. The app requires a connection to the backend for authenticated work.

`npm start` explicitly targets Expo Go. Use `npm run dev` instead when running an
installed custom development build.

```sh
npm run android
npm run ios
npm run web
```

The Android/iOS launch commands require a connected device or configured local
emulator/simulator. Web is useful for layout and API smoke testing, but does not
replace testing native document sharing, printing and file selection.

### Backend

The default API base is `https://petroz-backend.onrender.com`. To use another
deployment, copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL`, then restart
Expo. A physical phone needs a reachable HTTPS or LAN address, not your computer's
`localhost`. `EXPO_PUBLIC_*` values are public build configuration; never put
credentials or signing secrets there.

Set `EXPO_PUBLIC_WEB_URL` to your existing web frontend origin to include working
public `/bill/<token>` links in bill sharing/printing. Do not use the backend JSON
API URL or an Expo development address for customer-facing links.

## Navigation

- **Overview:** the role's existing landing tool.
- **Operations:** shifts, daily reports, sales, billing, dip, stock and products.
- **Money:** credit, cash, purchases, vendors, banking, capital and expenses.
- **More:** people, reports, offers, settings, activity and support.

Small roles get a simpler Home/Tools layout. Restricted destinations and actions
are permission-gated; the backend remains the authorization authority. Parked
web modules are deliberately excluded.

The dashboard's daily totals use saved sales, the configured business-day cutoff
and the existing cash/credit reconciliation rules. The separately labeled
current-shift section uses the existing dashboard API.

## Data and sessions

- Phone/password authentication uses the existing bearer-token API.
- Native tokens use Expo SecureStore. Web preview tokens use session storage.
- Sessions expire after at most 12 hours; app foregrounding and API 401 responses
  also check/end the session.
- Server data is cached only in memory and cleared when the session changes.
- Outlet changes remount local screens after confirmation.
- Writes are not automatically retried. Failed saves retain the editor and show
  the server error; financial records are never queued offline.
- Saved public bill links continue to use the existing public bill endpoint.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npx expo-doctor
npm run export
```

Tests cover transport errors, authorization navigation, token lifecycle,
secure-storage ordering and ported operational/financial calculations. Production
JavaScript export validates Android/iOS/web bundles; it is not a signed native
binary or proof that device integrations work.

Browser smoke checks use intercepted test fixtures, not production financial
writes. They cover all eight role landing screens, active module navigation,
failed-save retention/retry, outlet switching and session rejection.

## Release readiness

The app still needs acceptance testing against your accounts on physical Android
and iOS devices, especially file selection, PDF printing/sharing and large datasets.
No signed binaries or store submissions are included.

Existing backend constraints are exposed rather than hidden:

- Attendance business tenants require business type, business name and office
  address (set at admin create and editable in Attendance settings). They operate
  under their business workspace, not bunk/outlet setup.
- The backend strips shift-type configuration; those settings cannot be
  reliably edited until the backend supports persistence.
- Reopening an approved shift cannot clear its approval stamp through the current
  API, so staff access remains constrained by the existing rule.
- Billing history is limited to the latest 200 records by the existing API.
- Purchase corrections follow the backend's first-line/stock-consumption limits.

Branding uploads currently require appropriately sized images; the web image
auto-crop/resize interaction is not reproduced.

## Native builds

The development, preview and production profiles are in [eas.json](./eas.json).
Before distributing, confirm the identifiers in [app.json](./app.json) belong to
your organization and configure your own Expo project and signing credentials.

```sh
npm run apk
npx eas-cli@latest build --profile preview --platform android
npx eas-cli@latest build --profile development --platform ios
```

`npm run apk` builds a sideloadable Android APK locally and writes it to `dist/pettroz.apk`. The first run downloads a JDK and Android SDK into `~/.cache/pettroz-android` when they are not already installed.

These commands upload the project to Expo's build service and require your Expo
account. No cloud build or store submission is performed automatically.
