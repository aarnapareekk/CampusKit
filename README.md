# CampusKit

CampusKit is a MERN app for lending and borrowing campus equipment for free. Students can list gear, find dates that work and track who has each item.

[Watch the 16-second demo](#when-someone-else-books-first) · [Run locally](#run-locally) · [Try a loan](#walk-through-a-camera-loan) · [Run the 25 tests](#running-the-tests) · [Code0 review](#code0-in-vs-code)

I chose campus lending because a student might need a camera for a single shoot or a projector for one presentation. But if I were lending my own camera to someone I’d never met, a date on a calendar wouldn’t be enough.

I wanted to keep borrowing free, so I chose a simple exchange. The borrower leaves a nonessential ID card, such as a club ID, at pickup. They get it back when they return the gear. The app tracks each person’s confirmation without asking for a photo or number from the card.

![CampusKit catalog with search, dates and equipment filters](docs/catalog.png)

## Features

- **Browse without an account.** Search by item, description, category, location or lender. Filter by condition, pickup spot and dates.
- **Borrow gear.** Sign in, save favorites and reserve up to 14 days. If someone else books first, the app suggests the next opening that fits the whole loan.
- **Lend gear.** Choose **List an item**, add a catalog image or upload a JPG, PNG or WebP up to 10 MB, and set a pickup location. Manage the listing under **My loans → My listings**.
- **Track the exchange.** Either student can cancel before pickup. The lender records collection and return. The borrower separately confirms getting their card back.

## When someone else books first

Kabir needs a camera for two days. While he has the listing open, Tara reserves the 14th and the 16th. The 15th is free, but a single day won’t work. CampusKit offers the 17th and 18th together.

![Five steps in the running app showing a booking conflict, the next two available days, confirmation and the owner’s view](docs/booking-demo.webp)

**Use these dates** fills in both fields. Only **Reserve item** creates a booking. If another student takes those dates too, the server checks again and the dialog updates.

The [date search](src/library.js#L62) moves both endpoints forward one day at a time, preserving the requested duration. It stops at the first full opening or the 90-day limit. When a previous borrower is overdue, the app waits for the owner to record the return before suggesting dates.

## Run locally

Use Node.js 22.12 or newer with npm. Clone the repository, then install dependencies and build the app. If you already downloaded the source, open the folder containing `package.json` and start at `npm ci`.

```sh
git clone https://github.com/aarnapareekk/CampusKit.git
cd CampusKit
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

1. **Reserve as Kabir.** Search for the camera, tap the heart and open the listing from **Saved**. Choose today for both dates. Agree to leave a card, select **Reserve item** and open **My loans**. For the demo, simulate the exchange without using any real ID.
2. **Hand it over as Maya.** Open **My loans → Lending** and refresh if needed. Select **Mark collected → Confirm pickup** once Maya has the card and Kabir has the camera.
3. **Exchange them back.** When Maya gets the camera back and returns the card, select **Mark returned → Confirm return**. The camera is available again.
4. **Finish as Kabir.** Refresh **Borrowing**. Kabir still has one action under **Active**. Select **Got my ID card back** and check **History**. Both students can now see the completed exchange.

I kept the two return confirmations separate because Kabir might forget to reopen the app. The next student can borrow the camera as soon as Maya records its return. Kabir can still confirm receipt even if Maya has since removed the listing.

Contact links in **My loans** open the visitor’s email application. CampusKit sends no emails.

[Reservation dialog](docs/details.png) · [Mobile catalog](docs/catalog-390.png) · [Artwork credits](docs/Art-credits.md)

![The lender confirms getting a projector back and returning the borrower’s card](docs/lending.png)

## What happens if the camera comes back late?

The part of CampusKit I’d highlight is the difference between **reserving** something and **collecting** it.

Say Kabir has booked the camera for Friday. On Friday morning, Thursday’s borrower still has it. Kabir’s reservation is valid, but Maya has no camera to hand over. CampusKit keeps his reservation and shows Maya **Waiting for the previous return**. If she gets the camera back that afternoon, she can record the return and hand it to Kabir without asking him to book again.

The [loan](server/loans.js) and [listing](server/catalog.js) routes enforce the following rules.

- Either person can cancel before pickup. Only the owner can record the gear changing hands. Only the borrower can acknowledge receiving their card back. Existing loans made before this feature keep their original terms.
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

## Technology and architecture

React 19 and Vite build the browser interface. Node.js runs the Express 5 API. Zod validates requests and Mongoose maps the application’s users, sessions and listings to MongoDB.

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

Express serves the production build and API on the same origin. MongoDB stores a digest of each random session token. The API checks expiry even if the database’s TTL cleanup has yet to run. Public listings show the owner’s display name and availability. Only the lender and the borrower can see each other’s contact details for a loan.

### API reference

All paths below use the `/api` prefix. POST, PATCH and PUT payloads use JSON.

| Method and path | Purpose |
| --- | --- |
| GET /session · GET /health | Current member or guest, demo flag and database health through separate routes |
| POST /register · POST /login · POST /logout | Register with name, email and password, authenticate or revoke a session |
| GET /items · POST /items · DELETE /items/:id | Browse, list or archive gear |
| PUT /saved/:itemId | Set the desired saved state with `{"saved":true}` or `false` in the saved field |
| POST /items/:id/bookings | Reserve with `start` and `end` in YYYY-MM-DD format and `idPledgeAccepted: true` |
| GET /loans | The member's borrowing and lending records |
| PATCH /items/:id/bookings/:bookingId | Owner sends `status` of `collected` or `returned` with `handoverConfirmed: true` for new loans. Either party can send `{"status":"cancelled"}` before pickup. The borrower sends `{"pledgeReturned":true}` after return. |

A successful create returns 201. Invalid data returns 400, a missing session 401, denied actions 403, missing records 404 and conflicting changes 409. Errors use a JSON `error` field. Large bodies and excessive requests return 413 and 429 respectively.

## Running the tests

After `npm ci`, run the following from the project root. The API and browser suites start separate local MongoDB processes, even if you configured `MONGODB_URI`. The first run may download a MongoDB binary.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

With desktop Chrome already installed, skip the Chromium download and set `PW_CHROME=1` for the last command. In PowerShell run `$env:PW_CHROME='1'` followed by `npm run test:e2e`.

All 25 tests passed locally on Windows with Node 22.20 and Chrome. These are the cases I’d start with.

- **Two people reserve the same item.** The [API test](tests/api.test.js#L160) sends two overlapping requests together. It checks for one `201` and one `409`, then reads the item from MongoDB to confirm it contains exactly one booking.
- **One day is free but the borrower needs two.** The [mobile test](e2e/campuskit.spec.js#L213) creates two bookings, skips the short gap and verifies that accepting a suggestion leaves the loan list empty until the borrower confirms.
- **The ID card is handed back in person.** A [phone-sized browser test](e2e/campuskit.spec.js#L289) checks that the reservation sends only two dates and a yes/no agreement. [API tests](tests/api.test.js#L316) reject extra card details, a lender trying to confirm on the borrower’s behalf and a duplicate receipt.
- **A response arrives after sign-out.** The [browser test](e2e/campuskit.spec.js#L116) holds back a signed-in response until the user logs out. It then releases the response and tries to list an item. The sign-in dialog should still appear. The request counter in [App.jsx](src/App.jsx) stops the old response from restoring the signed-in screen.

The [five calendar tests](tests/availability.test.js) cover short gaps, leap day, overdue equipment and the final day of the booking window. Twelve API tests run against a separate MongoDB process. Eight Playwright tests use their own server on `127.0.0.1:4187` with a temporary database. The suites also cover permissions, saved items, photo uploads, mobile signup and demo access.

## Code0 in VS Code

Tools were used as well.

| Review task | How Code0 helped | Independent check and outcome |
| --- | --- | --- |
| Prevent a second pickup | Suggested checking whether another student still has the item, even when the booked dates don’t overlap. | The [collection handler](server/loans.js#L168) checks for an outstanding loan and repeats that check in the MongoDB write. The [lender view](src/Loans.jsx#L219) explains why pickup has to wait. |
| Test a late return | Suggested retrying the next pickup after the original borrower returns the gear. | The [regression test](tests/api.test.js#L272) gets a `409` on the first attempt, verifies the next booking stays reserved, records the return and confirms the second pickup succeeds. |
| Check demo access | Suggested switching off demos after a demo user and a regular user had both signed in. | The [session test](tests/api.test.js#L239) verifies that the demo session loses access, fresh demo logins fail and demo listings cannot be booked. The regular user stays signed in. |

## Known limitations

**Test the exchange with a club.** A card can get lost and some students may have no spare card. Keep government IDs and access cards with their owners. CampusKit records what each person confirms. It cannot verify an exchange, resolve a dispute or cover damage. I’d ask a club to pilot the flow with low-cost equipment and club-issued loan cards before considering more expensive gear.

**Shared demo accounts.** Keep personal details out of the demo. Setting `DEMO=false` hides seeded listings and blocks demo accounts, including owners with outstanding handovers. Finish those loans first. Before a campus rollout, I’d add student verification and review how long contact details stay visible in loan history.

**Use the campus clock.** Near midnight, “today” in UTC can differ from the day on a student’s phone. I’d give the client and server the same campus time zone and test bookings across midnight. Updates from another browser currently appear on refresh or navigation.

**Keep browsing fast as the catalog grows.** Loading the full catalog makes filtering simple for a small demo. As more students upload photos, I’d move filtering and pagination to the server and load thumbnails separately. Long booking histories would need archiving so each item document stays small.

The current photo checks cover file size and JPEG structure. A public service would also need independent image decoding, account recovery and moderation.
