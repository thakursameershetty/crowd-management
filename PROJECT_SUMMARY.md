# Crowd management dashboard: project summary

A single-page dashboard for venue operators, built for the Kloudspot frontend assessment. It shows how many people are inside a site, how many came, how long they stayed, and every entry and exit. It updates live over a socket.

**Live demo:** https://crowd-management-one-mu.vercel.app
**Test login:** `test@test.com` / `1234567890`

---

## 1. What the app does

A site picker and a date picker in the header drive every screen.

### Sign-in

- Email and password form. It checks the email format ("Enter a valid email address."), has a show/hide password toggle, and shows errors inline ("Invalid email or password.").
- After sign-in it returns you to the page you first asked for.
- In the session's last 5 minutes a banner counts down with a **Stay signed in** button. When the session ends, a sign-in dialog covers the page instead of sending you back to the login screen.

### Overview (dashboard)

- **Live occupancy:** people inside now, from the live feed. While the feed connects it shows the latest hourly average. It also shows entries, exits and net over the last 5 minutes, and the split across the site's security zones.
- **Footfall:** entries since midnight, compared with the same time yesterday, plus a 7-day trend.
- **Dwell time:** average visit length, compared with yesterday, plus a curve showing how visit lengths are spread.
- **Occupancy over time:** average people inside per hour, overlaid on yesterday or the same day last week.
- **Popular times:** busyness by hour, as a 24-hour clock or as bars. "Usual" levels come from the previous four same weekdays. The expanded view adds a sortable hour-by-hour table.
- **Gender mix:** this is where demographics live; there is no separate demographics screen. It shows male and female occupancy over the day as one stacked chart, so the top edge is everyone inside.
- **Live activity:** a running list of entries and exits from the live feed.
- Most cards can be opened in a larger full view.

### Visitor log (entry and exit records)

- Three summary cards: visits, average visit length, and people inside.
- **List view:** a paginated table of visits with visitor, gender, zone, entered, left, duration and status (inside or exited). Page size is adjustable.
- **Timeline view:** one row per person and one bar per visit across the day.
- Search by name. A filter tray covers time of day, security zone, status and gender. Export what you see as CSV or Excel.
- Clicking a visit shows its details. From there, a person page shows that visitor's history over the last 7, 14 or 30 days.
- While you scroll, the search and filters stay pinned under the header and the list widens to the page edges.

### Alerts

- A bell with an unread count, plus an Alerts page.
- It flags movement into or out of high-security zones, and zones filling up fast. By default a zone counts as filling up after a rise of 10 or more people and 30% or more within 10 minutes; users can pick other sensitivities.
- The Alerts page has search, a time window, a "This site only" switch and filter chips by alert type.

### Profile

One settings page rather than separate cards:

- A header with the signed-in account (name, role, email), the data source in use, when the session ends, and **Sign out**.
- **Data:** choose the live Kloudspot API or the in-browser demo data, and the **Show saved data first** setting (see "Slow responses" below).
- **Notifications:** what the alert bell reports and how.
- The app starts on the live API. Demo mode shows an amber "Demo data" pill beside every page title, and signing out of demo mode switches back to the live API.

---

## 2. Tech stack

The app is React 19 with TypeScript, built with Vite, with charts drawn by hand using d3 and plain CSS. The "Why" column gives only reasons written down in the code or README; where none is written, it says so.

| Piece | What it does here | Why (as recorded) |
| --- | --- | --- |
| React 19 + TypeScript | UI and type checking (`npm run typecheck`) | Not recorded |
| Vite 8 | Dev server and production build | Route-level code splitting: everything behind sign-in loads on demand, so the chart code loads only after login |
| React Router 7 | Pages, the guard that sends signed-out users to login, and the return to the requested page | Not recorded |
| d3 | Scales and shapes for the charts (trend line, visit-length curve, occupancy and gender charts) | Not recorded |
| motion / framer-motion | Animated icons and chart transitions | Animations follow the OS "reduce motion" setting |
| socket.io-client | Live `alert` and `live_occupancy` events | The Kloudspot backend sends live data over Socket.IO |
| lucide-react | Icons | Not recorded |
| Plain CSS with custom properties | All styling, no UI framework | Not recorded |
| oxlint | Linting | Enforces the module import rules: modules reach each other only through their public `index.ts` |

**How the code is organised:** a "modular monolith".

```
src/
  app/        routes, providers, app shell
  contracts/  shared types (API entities, live events)
  core/       config, HTTP client, API gateway, in-browser demo backend
  shared/     domain-free UI, icons, charts, hooks, helpers
  modules/    auth, sites, realtime, dashboard, entries, profile
```

The linter enforces these boundaries.

---

## 3. How it talks to the Kloudspot API

The app uses REST for history and Socket.IO for live events, against `https://hiring-dev.internal.kloudspot.com` by default. Every REST call goes through one HTTP client (`src/core/api/http-client.ts`).

### Endpoints

| Endpoint | Used for |
| --- | --- |
| `POST /api/auth/login` | Sign in; returns a JWT |
| `GET /api/sites` | Sites, each with its timezone and zones; every other call needs a `siteId` |
| `POST /api/analytics/footfall` | Footfall card and its 7-day trend |
| `POST /api/analytics/dwell` | Dwell time card |
| `POST /api/analytics/occupancy` | Occupancy chart, Popular times, and the live card's fallback value |
| `POST /api/analytics/demographics` | Gender mix card |
| `POST /api/analytics/entry-exit` | Visitor log (paged), the visit-length curve, the zone split before the feed connects |
| Socket.IO `alert`, `live_occupancy` | Live entries and exits, alerts, live occupancy |

### Auth

- The JWT from login goes on every request as `Authorization: Bearer <token>`. It is kept in the browser, separately for the live and demo data sources.
- A `401`, or a `403` whose message mentions the token, means the session has ended. The client then holds every request, shows the sign-in dialog over the page, and re-sends the held requests with the new token. No filter or view is lost.
- The socket sends the same token in its handshake (`auth: { token }`) and uses the WebSocket transport only.

### Live updates (Socket.IO)

- `alert` events carry `direction: "entry" | "exit"`. They feed the live In / Out / Net counts, the Live activity list and the alert bell.
- `live_occupancy` arrives one zone at a time. The app keeps the latest count per zone and adds them up for the site.
- Payload fields are read defensively, trying several common names, because the socket payloads are not documented.
- The live card shows whether the feed is connecting or live. A reconnect clears the In / Out counts, because the gap makes them incomplete.
- There is no fixed polling. While viewing today, new alerts for the site trigger a silent re-fetch of the REST data, at most every 30 s on the Overview and every 15 s on the Visitor log.

### Slow responses

- **Loading:** each card fetches on its own and shows its own skeleton, so one slow endpoint doesn't block the page. The Timeline view has a skeleton shaped like the timeline.
- **Timeouts:** a request is aborted after 60 s and shows "The server is taking too long to respond. Please retry." A `502`, `503` or `504` shows the same message.
- **Retries:** a failed card shows a **Retry** button, and each card has its own refresh button. There is no automatic retry; the only automatic re-send is after signing in again.
- **Cancelling:** changing the site or date aborts the requests still in flight for the old one.
- **Saved data:** the last result of each request is kept in memory and in the browser's storage, so a reload shows it at once and refreshes it quietly. An "Updating saved data" pill shows in the header meanwhile. Stored results belong to one account and data source, expire after a day, are capped at 60 entries and 1 MB each, and are wiped on sign-out. Profile has a switch to turn this off.

---

## 4. Tricky parts

### Timezone day boundaries (`src/shared/lib/time.ts`)

- "Today" is computed in the site's timezone (for example Asia/Dubai, taken from `/api/sites`), not the browser's, so day boundaries match the backend.
- `zonedMidnight(date, tz)` turns a calendar date into the UTC time of that venue's midnight. It looks up the timezone's offset twice, so it stays correct on days when clocks change.
- `todayIn(tz)` gives the venue's current date as `YYYY-MM-DD`.
- The API rounds query windows to whole hours, so hourly buckets that fall outside the selected day are dropped.
- The visitor log's `entryLocal` / `exitLocal` strings turned out to be UTC despite their names, so times are formatted from `entryUtc` / `exitUtc` in the site's timezone.

### Same time yesterday

- `dayWindows(date, tz)` builds two windows. The current one runs from the venue's midnight to now (or to the end of the day for a past date). The comparison one starts at yesterday's midnight and covers the same elapsed time. At 15:00, today's footfall is compared with yesterday's up to 15:00, not with all of yesterday.
- `comparisonWindow(…, daysBack)` does the same for any earlier day; the Occupancy chart uses it for "same day last week".
- A percentage change is shown only when the earlier figure is at least 20% of today's. Below that, the earlier figure is usually a gap in the data, and "up 500%" would be true but misleading. The raw figure is shown instead, or "No visits recorded yesterday to compare" when there were none.

### Grouping socket updates (`src/modules/realtime/context/SocketContext.tsx`)

- Incoming events go into a buffer that is committed to the screen at most every 500 ms, so a burst of events causes one re-render, not one per event.
- While the browser tab is hidden nothing is committed. The buffer is applied once when the tab comes back.
- The buffer stays bounded: alerts are capped at 500, occupancy keeps only the latest value per site and zone, and the In / Out log keeps 15 minutes.
- Because `live_occupancy` reports one zone at a time, the app keeps a running tally per zone. The zone split on the live card is drawn only once every zone has reported, so it never shows a half-filled split with wrong shares.
- The same feed drives "filling up" alerts: a zone whose count rises fast within 10 minutes raises one warning, then stays quiet about that zone for 15 minutes.

---

## 5. Known limits and what I'd do next

### Known limits

- **No automated tests.** There are no test files in the repository; checks are `typecheck`, `lint` and `build`.
- **Little history on the live API.** The staging backend keeps only recent data, so the comparison with yesterday, the 7-day trend and the "usual" pattern in Popular times often say there is no earlier data. The demo data source (`VITE_DATA_SOURCE=mock`, or the switch in Profile) has weeks of history.
- **Slow staging backend.** The README notes some endpoints take 20–60 s under load. The app softens this with per-card loading, a 60 s timeout and saved data, but cannot make the first load faster.
- **No automatic retries.** A failed request waits for the user to press Retry.
- **Saved data expires after a day**, even for past days whose numbers never change. Results over 1 MB (such as a whole day of visits for the Timeline view) stay in memory only, so they load again after a reload.
- **Many separate requests.** The 7-day footfall trend makes one request per day, and Popular times makes one per earlier weekday.
- **Undocumented socket payloads.** They are read defensively; a change in field names on the server could still go unnoticed.
- **Duplicate animation packages.** Both `motion` and `framer-motion` are installed and imported.
- **Design reference.** The Figma prototype wasn't accessible, so the visuals follow the brief's layout rather than the prototype's exact styling.

### What I'd do next

1. Keep saved results for past days much longer, so a reload only asks the server for today's data.
2. Load the cards that are on screen first, and start the trend, the visit-length curve and the Popular times history after them.
3. Cap how many requests run at once, so the slow backend isn't hit with about 20 at the same time.
4. Add unit tests for the timezone helpers, the comparison windows and the socket batching.
5. Remove the duplicate animation package.

---

## 6. Running it locally

Requires **Node 20.19 or newer** (`.nvmrc` pins Node 24).

```bash
npm install
cp .env.example .env     # optional: the defaults already point at the staging API
npm run dev              # http://localhost:5173
npm run build            # type-check + production build into dist/
npm run preview          # serve the production build
npm run typecheck
npm run lint             # also enforces the module import rules
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_DATA_SOURCE` | `api` | `api` (real backend) or `mock` (in-browser demo data with weeks of history) |
| `VITE_API_BASE_URL` | `https://hiring-dev.internal.kloudspot.com` | REST API base URL |
| `VITE_SOCKET_URL` | same as the API | Socket.IO server URL |

**Live demo:** https://crowd-management-one-mu.vercel.app (sign in with `test@test.com` / `1234567890`)
