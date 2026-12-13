# CampusKit

CampusKit is a MERN app that lets students borrow equipment from each other.

I chose campus lending for this project because some of the most useful things on campus are things you only need once in a while. If I need a camera for a shoot on Friday, I’d like to see who can lend me one that day and where I can pick it up.

I wanted the catalog to feel welcoming and still be easy to scan on a phone. Each card shows the item, pickup spot and availability. You can browse and check dates before signing in.

![CampusKit catalog with search, dates and equipment filters](docs/catalog.png)

## Run locally

Use Node.js 22.12 or newer with npm. Run these commands from the directory containing `package.json`.

```sh
npm ci
npm run build
npm start
```

Open [CampusKit on port 4000](http://127.0.0.1:4000/). The health endpoint at [GET /api/health](http://127.0.0.1:4000/api/health) reports database readiness. Stop the foreground server with Ctrl+C.

- **Local MongoDB** starts automatically when `MONGODB_URI` is unset. The first launch downloads a MongoDB executable and may take a few minutes. Later launches reuse the cached executable. A real `mongod` process stores data in `.local-db` using WiredTiger. The default web server and local database bind to the loopback interface.
- **Existing MongoDB** works by copying `.env.example` to `.env` and setting `MONGODB_URI` to a dedicated database. A failed configured connection stops startup. Use a separate empty database for the demo. The seed runs only when the users and items collections are both empty.
- **Development** uses `npm run dev` after `npm ci`. Open the Vite URL printed in the terminal. Its API proxy expects Express on port 4000. Stop any previous server first. Rebuild before using `npm start` or running browser tests after a frontend change.
- **Configuration** supports `HOST`, `PORT`, `LOCAL_DB_PATH`, `DEMO` and `SECURE_COOKIE`. For an HTTPS deployment, use `SECURE_COOKIE=true`, a dedicated authenticated database and `DEMO=false`. The demo is intended for local evaluation with fictional data.

## Walk through a camera loan

I’d start the demo with the **Mirrorless Camera**. The same booking looks different to the student borrowing it and the student responsible for handing it over.

Open a normal browser window and a private window so each account has its own session. Both fictional accounts have shortcuts under **Sign in**.

| Account | Demo email | Demo password | Role in this example |
| --- | --- | --- | --- |
| Kabir Shah | `kabir@example.test` | `CampusKit42` | Borrows the camera |
| Maya Rao | `maya@example.test` | `CampusKit42` | Owns the camera |

1. **Reserve as Kabir.** Search for the camera, tap the heart and open the listing from **Saved**. Choose today for both dates, reserve it and open **My loans**.
2. **Hand it over as Maya.** Open **My loans → Lending**. If the page was already open, select **Refresh**. When Kabir picks up the camera, select **Mark collected**.
3. **Check both screens.** Refresh Kabir’s **Borrowing** tab. He can see the collection, but only Maya can mark the camera returned.
4. **Finish the loan.** Select **Mark returned** as Maya. After a refresh, both students can find the loan in **History** and the camera is available again.

To try lending something of your own, choose **List an item**. Pick a sample photo or upload a JPG, PNG or WebP file up to 10 MB. The listing appears under **My listings**. The same student can borrow someone else’s camera and lend their own guitar with one account.

The catalog supports search by title or owner and filters for category, condition, pickup location and dates. Sign in to publish, save or reserve an item. Contact links open the visitor’s email application. CampusKit sends no emails.

[Reservation dialog](docs/details.png) · [Mobile catalog](docs/catalog-390.png) · [Artwork credits](docs/Art-credits.md)

![Owner tracking an upcoming handover and an item awaiting return](docs/lending.png)

## What happens if the camera comes back late?

The part of CampusKit I’d highlight is the difference between **reserving** something and **collecting** it.

Say Kabir has booked the camera for Friday. On Friday morning, Thursday’s borrower still has it. Kabir’s reservation is valid, but Maya has no camera to hand over. CampusKit keeps his reservation and shows Maya **Waiting for the previous return**. If she gets the camera back that afternoon, she can record the return and hand it to Kabir without asking him to book again.

The [loan](server/loans.js) and [listing](server/catalog.js) routes enforce the following rules.

- Either person can cancel before pickup. Only the owner can confirm pickup or return.
- If nobody collects an item, its reservation appears cancelled after the last booked day. If someone collects it and misses the return date, new reservations are blocked until the owner records the return.
- A loan lasts 1–14 calendar days and must end within 90 days. Both endpoints count, so choosing today twice gives a one-day loan. Dates use UTC.
- Students cannot reserve their own items. Owners can remove a listing once all active loans are resolved. The app archives it, clears saved references and keeps past loans in each participant’s history.

### What if two people book at the same time?

Both students might see the camera as available. The important check happens when [the server writes the booking](server/loans.js), even if the browser checked availability a moment earlier.

For example, a booking for Monday through Wednesday overlaps one starting Wednesday. A Thursday pickup is fine. In code, two ranges overlap when both of these comparisons are true.

```js
existing.start <= end && existing.end >= start
```

Each item holds its own bookings. That lets MongoDB check for conflicts and add the new reservation in **one conditional write**. If two students request the same free dates, one gets a confirmation and the other gets a `409 Conflict`. The dialog refreshes the calendar so the second student can try another date.

## Architecture

```text
React in the browser
  ├─ Explore, Saved, My loans, native dialogs
  └─ fetch /api + HttpOnly session cookie
       └─ Express 5 middleware and routes
            ├─ Zod request validation and permission checks
            └─ Mongoose → MongoDB users, sessions and items with embedded bookings
```

| Code | Responsibility |
| --- | --- |
| [src/App.jsx](src/App.jsx) and [src/library.js](src/library.js) | Hash navigation, session and request state, stale-read protection, dates, availability, image processing |
| [Explore](src/Explore.jsx), [Forms](src/Forms.jsx), [Loans](src/Loans.jsx) and [Common](src/Common.jsx) | Search, dialogs, listing and loan actions, reusable grid and date inputs |
| [server/index.js](server/index.js) and [server/app.js](server/app.js) | Database lifecycle, static files, security headers, request limits and JSON errors |
| [server/auth.js](server/auth.js) and [server/models.js](server/models.js) | Salted scrypt passwords, seven-day revocable sessions, schemas and indexes |
| [server/catalog.js](server/catalog.js) and [server/loans.js](server/loans.js) | Public listing projections, saved items, reservation guards and permitted transitions |

The client uses React 19, Vite, Lucide icons, local Manrope and Fraunces fonts and plain CSS. The Express server serves the production build and API on the same origin. Only a digest of each random session token is kept in MongoDB. The API checks expiry even if the database's TTL cleanup has yet to run. Public listings contain the owner's display name and availability. Loan contacts are returned only to the owner and relevant borrower.

### API reference

All paths below use the `/api` prefix. POST, PATCH and PUT payloads use JSON.

| Method and path | Purpose |
| --- | --- |
| GET /session · GET /health | Current member or guest, demo flag and database health through separate routes |
| POST /register · POST /login · POST /logout | Register with name, email and password, authenticate or revoke a session |
| GET /items · POST /items · DELETE /items/:id | Browse, list or archive gear |
| PUT /saved/:itemId | Set the desired saved state with `{"saved":true}` or `false` in the saved field |
| POST /items/:id/bookings | Reserve with `start` and `end` in YYYY-MM-DD format |
| GET /loans | The member's borrowing and lending records |
| PATCH /items/:id/bookings/:bookingId | Set `status` to `collected`, `returned` or `cancelled` |

A successful create returns 201. Invalid data returns 400, a missing session 401, denied actions 403, missing records 404 and conflicting changes 409. Errors use a JSON `error` field. Large bodies and excessive requests return 413 and 429 respectively.

## Running the tests

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

With desktop Chrome already installed, skip the Chromium download and set `PW_CHROME=1` for the last command. In PowerShell run `$env:PW_CHROME='1'` followed by `npm run test:e2e`.

All 15 tests passed locally on Windows with Node 22.20 and Chrome. If you’re reviewing the code, I’d start with two tests that show what happens when the timing goes wrong.

- **Two people reserve the same item.** The [API test](tests/api.test.js#L157) sends two overlapping requests together. It checks for one `201` and one `409`, then reads the item from MongoDB to confirm it contains exactly one booking.
- **A response arrives after sign-out.** The [browser test](e2e/campuskit.spec.js#L101) holds back a signed-in response until the user logs out. It then releases the response and tries to list an item. The sign-in dialog should still appear. The request counter in [App.jsx](src/App.jsx) stops the old response from restoring the signed-in screen.

The nine API tests run against a separate MongoDB process. The six Playwright tests start their own server on `127.0.0.1:4187` with a temporary database. The suites also cover permissions, date limits, late returns, saved items, photo uploads, mobile signup and demo access.

## What I’d change before a campus rollout

**Privacy comes first.** The demo accounts are shared, so keep personal details out of them. Before using CampusKit with real students, I’d disable the demo accounts, verify campus identities and review how long contact details should stay visible in loan history. Setting `DEMO=false` blocks demo access and hides seeded listings while preserving history.

**Use the campus clock.** Near midnight, “today” in UTC can differ from the day on a student’s phone. I’d give the client and server the same campus time zone and test bookings across midnight. Updates from another browser currently appear on refresh or navigation.

**Keep browsing fast as the catalog grows.** Loading the full catalog makes filtering simple for a small demo. As more students upload photos, I’d move filtering and pagination to the server and load thumbnails separately. Long booking histories would need archiving so each item document stays small.

The current photo checks cover file size and JPEG structure. A public service would also need independent image decoding, account recovery and moderation.
