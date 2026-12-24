# Web performance

Status: **on DEV.** Public routes ~600 KB of JavaScript (gzip), from 1,325. Target 450 not reached.

## Rules (do not undo)
- Icons: `lucide-react-native/icons/<name>`; the main file is banned by ESLint (type imports are fine).
- Expo Router `asyncRoutes` on web production only (`app.config.ts`).
- Metro puts anything shared by two lazy chunks into `__common`, which EVERY page loads. So all
  sign-in and signed-in screens are ONE lazy chunk: add a screen in `src/dashboard/routes/`, list it in
  `src/dashboard/screens.ts`, and make the `app/` file `export default dashboardRoute('<key>')`.
- In code a public page or the root layout reaches, import the file, not a barrel
  (`@/features/auth`, `components/layout`, `components/shared`, ...).
- `locales/en/signedIn.json` loads with that chunk; `common.json` is for public pages and the root layout
  (`signedIn.test.ts`). A new language needs both files.
- Web stand-ins, native unchanged: `lib/keyboard`, `lib/gesture`, `components/ui/motion` (keeps
  Reanimated and keyboard-controller out), `lib/webShims` through `metro.config.js` (zod languages,
  all of date-fns, Realtime). A new use of those libraries must go through the wrappers.

## Loading and failures
- `app/+html.tsx`: ring until the app draws; a failed `/_expo/static` script reloads once, then a retry screen.
- `vercel.json` answers 404 for a missing build file; `sw.js` (v3) never stores HTML as a script.

## Size guard
`scripts/bundle-size.mjs` runs after `build:web` and fails above 620 KB on the public routes.

## Where the rest is (gzip KB, public route)
Router, react-native-web, React: 282. Shared: 315 (zod ~53, Supabase ~55, date-fns-tz and date-fns,
react-hook-form, TanStack Query, i18next, svg, booking and chat code).
To get near 450: `zod/mini`, no supabase-js on public pages, or a smaller router. Each is a larger change.

## Not checked
Real browsers and devices (checked in jsdom against DEV). Offline, a signed-in screen needs the
dashboard chunk to have been loaded once.
