# WMS · Waste Management System

ESC591 Software Engineering mini project prototype (Ananya Shree, 16500124002).

Citizens ask for waste pickups and report problems, the ward office schedules each pickup (date, time slot, collector,
vehicle), collectors mark pickups done with the weight of each waste category, and recyclable weight is followed
until it reaches a recycling unit. The corporation, people, phone numbers and addresses are made up.

## Tech stack

| Layer | Used |
|---|---|
| Front end | React 19 + React Router 7, built with Vite 7 |
| Back end | Node.js 22 + Express 5, express-session |
| Database | SQLite through Node's built-in `node:sqlite` (file `data/wms.db`) |
| Passwords | scrypt with a random salt (`node:crypto`) |
| Tests | Node's built-in test runner (`node --test`) |

## Run it

Needs Node.js 22.13 or newer.

```bash
npm install
npm run dev        # http://127.0.0.1:5108 with hot reload
```

Production build:

```bash
npm run build
npm start          # serves dist/ and the API on port 5108
```

`npm run seed` wipes and refills the demo data. `npm test` runs the API tests (each test file uses its own temporary database).

## Demo accounts (password `demo1234`)

| Role | Email |
|---|---|
| Citizen | citizen@example.com |
| Waste collector | collector@samplemc.example.org |
| Administrator | admin@samplemc.example.org |

New citizens can also register from the sign-in page. Staff accounts are made by the administrator under People.

## What each role can do

- **Citizen**: register, sign in, request a pickup (waste category, ward, address, optional preferred date and slot),
  follow it (Submitted → Scheduled → Collected), cancel it while pending, raise a complaint and read the office reply,
  search the sorting guide.
- **Waste collector**: see today's and upcoming pickups, mark a pickup collected with the weight of each category,
  or report that it could not be collected (it goes back to the office queue), update recycling records, add or
  re-classify items in the sorting guide.
- **Administrator**: dashboard, schedule and reschedule pickups (slot limit of 4 pickups per collector per slot,
  no Sundays, up to 30 days ahead, no vehicle under repair), cancel requests, answer complaints, recycling records,
  vehicles, people (add staff, switch accounts off, unlock sign-in), activity log, and the waste collection summary
  report for a date range (printable).
- **Everyone**: in-app notifications (bell), own profile and password change.

## SRS functional requirements covered

| SRS requirement | Where |
|---|---|
| User registration | `/register`, `POST /api/auth/register` |
| Login | `/`, `POST /api/auth/login` (locks for 15 minutes after 5 wrong passwords) |
| Waste collection (pickup requests) | `/requests/new`, `POST /api/requests` |
| Waste segregation | five categories (wet, dry, recyclable, hazardous, e-waste), sorting guide `/guide`, weight per category at pickup |
| Vehicle management | `/vehicles`, `/api/vehicles` |
| Complaint management | `/complaints`, `/api/complaints` |
| Collection tracking | status tracker and history on `/requests/:id` |
| Report generation | `/reports`, `GET /api/reports?from=&to=` |
| Notifications | bell in the top bar, `/api/notifications` |

Not built (listed in the SRS as future enhancements): GPS tracking, smart bins, online payment, mobile app, AI sorting.

## Test cases (All Test Case.xlsx) and the automated tests

| Test case | Automated test |
|---|---|
| WMS_TC_001 Registration and login | `tests/auth.test.js` |
| WMS_TC_002 Waste report submission | `tests/requests.test.js` (TC02) |
| WMS_TC_003 Segregation and classification | `tests/manage.test.js` (TC03) |
| WMS_TC_004 Collection request and pickup scheduling | `tests/requests.test.js` (TC04) |
| WMS_TC_005 Recycling tracking | `tests/manage.test.js` (TC05) |
| WMS_TC_006 Complaint registration and tracking | `tests/manage.test.js` (TC06) |
| WMS_TC_007 Admin dashboard and report | `tests/manage.test.js` (TC07) |

## Project layout

```
server/            Express API
  index.js         starts the app (Vite in dev, dist/ in production)
  app.js           routes, session, JSON-only guard
  db.js            schema and local-date helpers
  seed.js          demo data
  lib.js           shared rules (slot checks, notifications, row views)
  routes/          auth, requests, complaints, manage (recycling/guide/vehicles/people), reports
shared/labels.js   categories, slots, statuses (used by both sides)
src/               React pages and components
tests/             API tests
```

## Deploy on Render

`render.yaml` is a Render Blueprint (free plan). In Render: New → Blueprint → pick the repository. The free plan has
no lasting disk, so the database is re-seeded with the demo data whenever the service restarts.
