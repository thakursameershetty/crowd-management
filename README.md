# Crowd Management System — Frontend

A single-page dashboard for monitoring venue occupancy, footfall, dwell time, demographics and visitor entry/exit records, with real-time updates over Socket.IO.

**Live demo:** https://crowd-management-one-mu.vercel.app
**Test login:** `test@test.com` / `1234567890`
**Project summary:** [PROJECT_SUMMARY.md](PROJECT_SUMMARY.md) — what each screen does, how the app talks to the API, the tricky parts and known limits.

> [!NOTE]
> The app runs on the real staging backend by default. Its simulation keeps only recent data (at the time of writing, from this morning on), so comparisons with yesterday, the 7-day trend and the "usual" pattern in Popular times say plainly that there is no earlier data instead of showing zeros. To see those features with weeks of history, switch to **Demo data** on the Profile page, or run with `VITE_DATA_SOURCE=mock`.

## Data source: real API or simulation

By default the app talks to the real backend: REST for analytics and the visitor log, Socket.IO for `alert` and `live_occupancy`. Notes on what the server actually sends:

- `live_occupancy` arrives **one zone at a time** (`siteId`, `siteOccupancy`, `zoneId`, `zoneOccupancy`, `genderCount`). The app keeps a per-zone tally, and fills zones that haven't reported yet from today's open visits in the visitor log.
- `alert` carries `direction: "entry" | "exit"`, which feeds the live In / Out / Net counts.
- The visitor log's `entryLocal` / `exitLocal` strings are UTC despite the name, so times are formatted from `entryUtc` / `exitUtc` in the site's timezone.

`VITE_DATA_SOURCE=mock` switches to an **in-browser simulation** (`src/core/mock/`) with the same response and socket shapes:

- Every visit for a site and day is simulated, with realistic hourly patterns (mall evening peaks, station rush hours, 24 h airport traffic), weekend effects and log-normal dwell times. All metrics come from those visits, so they agree with one another: footfall = number of entry rows, and male + female = occupancy.
- It's deterministic: the same site and day always give the same numbers. Today's data grows as the clock moves.
- A mock socket emits `alert` and `live_occupancy` events from the same simulated visits.
- Logins are the same test accounts (`test@test.com` / `1234567890`).

The UI code doesn't change between the two; only `src/core/api/gateway.ts` and the realtime socket provider pick the source.

## Features

| Screen | What it does |
|---|---|
| **Login** | Email/password with validation, a show/hide password toggle and inline errors. Redirects to the page originally requested. |
| **Overview** | Live occupancy (with In / Out / Net over the last 5 minutes and the split by security zone), Footfall with a 7-day trend, and Dwell time with the spread of visit lengths, each compared with the same time yesterday. Occupancy over time (vs yesterday or last week), Popular times (clock or bars, with an hour table in the expanded view), Gender mix (the demographics), and a Live activity feed. Most cards open in a larger full view. |
| **Visitor log** | Summary cards, then every visit as a paginated **list** (name, gender, zone, entry, exit, duration, *Inside/Exited* status) or a **timeline** (a row per person, a bar per visit). Search, filters (time of day, zone, status, gender), CSV/Excel export, visit details and a per-person history page. Search and filters stay pinned while scrolling. |
| **Alerts** | High-security movement and zones filling up fast (by default +10 people and +30% within 10 minutes), with search, a time window and type filters. A bell with an unread count opens a panel from any page. |
| **Profile** | Account and session, the live API / demo data switch, the *Faster reloads* setting and alert preferences. |

Applies across the app:
- **Site selector and date picker** drive every view. "Today" is computed in the **site's timezone** (from `/api/sites`), not the browser's, so day boundaries match the backend.
- **Fair comparisons:** when viewing today (a partial day), values are compared with the *same elapsed time yesterday*, not all of yesterday.
- **Auth:** route guard and a JWT on every request. In the session's last 5 minutes a banner offers *Stay signed in*. When the session ends (a `401`, or a `403` about the token), requests are held, a sign-in dialog covers the page, and the held requests are re-sent with the new token, so no view or filter is lost. Tokens are never logged.
- **Resilience:** every widget loads independently with its own skeleton, error and retry, and empty states. In-flight requests are aborted when the site or date changes.
- **Saved data:** the last result of each request is kept in memory and in the browser, so a reload shows it at once while the latest loads (an *Updating saved data* pill shows meanwhile). Kept per account and data source for a day, wiped on sign-out; Profile → *Faster reloads* turns it off.
- **Performance:** route-level code splitting, so the chart library loads only after login. The current value and the comparison value are fetched separately, so headline numbers appear as soon as they arrive.
- **Responsive:** desktop-first layout that collapses to a drawer navigation on small screens. Uses semantic HTML, labelled controls and visible focus.

## Tech stack

React 19 · TypeScript · Vite · React Router · d3 · motion · socket.io-client · plain CSS (custom properties, no UI framework).

## Getting started

Requires **Node ≥ 20.19** (Vite 8). `.nvmrc` and `.tool-versions` pin Node 24.

```bash
npm install
cp .env.example .env     # optional: defaults already point at the staging API
npm run dev              # http://localhost:5173
npm run build            # type-check + production build to dist/
npm run preview          # serve the production build
npm run typecheck
npm run lint             # also enforces the module import rules
```

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `VITE_DATA_SOURCE` | `api` | `api` (real backend) or `mock` (simulated) |
| `VITE_API_BASE_URL` | `https://hiring-dev.internal.kloudspot.com` | REST API base URL |
| `VITE_SOCKET_URL` | same as API | Socket.IO server URL |

## Project structure

The app is a **modular monolith**. Each product domain is a self-contained module, and modules reach each other
only through their public `index.ts`; shared types live in `contracts/`. `npm run lint` enforces these import rules.

```
src/
  app/          composition root: routes, providers, app shell (Layout)
  contracts/    shared types: API entities and real-time events (types only)
  core/         config + env, HTTP client and backend gateway, in-browser mock backend
  shared/       domain-free ui, icons, charts, hooks, lib (format, timezone-aware time, csv/xlsx)
  modules/
    auth/       login, JWT session, route guard
    sites/      site list, selected site and date
    realtime/   Socket.IO feed, live occupancy, alerts panel
    dashboard/  Overview page and its cards and charts
    entries/    Visitor log (list and timeline), person page, filters, export
    profile/    profile and data-source switch
```

## API usage

| Endpoint | Used for |
|---|---|
| `POST /api/auth/login` | Sign in and get a JWT |
| `GET /api/sites` | Site list, timezone and zones (supplies the `siteId` every analytics call needs) |
| `POST /api/analytics/footfall` | Footfall card (current and previous period) and its 7-day trend |
| `POST /api/analytics/dwell` | Avg dwell card |
| `POST /api/analytics/occupancy` | Occupancy chart, Popular times and the occupancy card fallback |
| `POST /api/analytics/demographics` | Gender mix card |
| `POST /api/analytics/entry-exit` | Visitor log (`pageNumber` starts at 1), visit-length spread, zone split until the live feed connects |
| Socket.IO `alert`, `live_occupancy` | Real-time alerts and live occupancy |

## Assumptions & notes

- **Socket payloads aren't documented** in Swagger. The client reads them defensively: it looks for common field names such as `siteId`, `zoneName`, `severity`, `action`, `occupancy` and `count`, and falls back gracefully. If a site-level occupancy event isn't sent, live occupancy is the sum of the latest per-zone counts. The socket connects to the API host with the JWT in the handshake `auth`.
- **Live Occupancy** shows the socket value when one is available. Otherwise it shows the API's latest hourly average occupancy for the selected day.
- **Occupancy/demographics buckets** that the API returns outside the selected day (it rounds the window to whole hours) are filtered out.
- **No fixed polling:** live data comes over the socket. While viewing today, incoming alerts trigger a quiet refresh of the analytics, at most every 30 s on the Overview and every 15 s on the Visitor log. Each card also has a **Refresh** button.
- **Backend latency:** some staging endpoints are slow (20–60 s under load). Each widget renders independently, so the rest of the page isn't blocked, and saved data covers reloads. Requests time out after 60 s and show a message with a **Retry** button instead of spinning forever; there is no automatic retry.
- The Figma prototype wasn't accessible to me, so the visual design follows the brief's layout rather than the prototype's exact styling (the brief lists pixel-perfect styling as out of scope).

## Deployment

The app is a static SPA, and routing works on refresh in both cases:
- **Vercel:** import the repo; `vercel.json` rewrites all routes to `index.html`.
- **Netlify:** build command `npm run build`, publish directory `dist`; `public/_redirects` handles routing.
