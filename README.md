# Athlete Performance Portal

A production-quality portal for managing athletes across **Districts → Assessment Centers → Participants**,
each assessed with **4 standardized videos** (Sprint, Jump, Plank, Agility/Shuttle Run), with
**WhatsApp OTP** authentication, normalized scoring and **dense ranking** with leaderboards.

> Built with **Next.js 14 (App Router) · TypeScript (strict) · Tailwind CSS · shadcn/ui-style components ·
> Prisma + SQLite (Postgres-compatible schema) · zod · jose · recharts · Vitest · Playwright**.

---

## Quick start (< 5 minutes)

```bash
# 1. Install dependencies (also runs `prisma generate`)
npm install

# 2. Configure environment (dev WhatsApp provider, no credentials needed)
copy .env.example .env        # Windows
# cp .env.example .env        # macOS/Linux

#    Then set SESSION_SECRET (required, >= 32 chars — there is NO fallback):
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
#    …and paste the output as the value of SESSION_SECRET in .env

# 3. Create the database and load realistic sample data
npm run db:push
npm run db:seed

# 4. Run
npm run dev                   # http://localhost:3000
```

That's it — `WHATSAPP_PROVIDER=dev` is the default, so **no WhatsApp credentials are needed**:
the 6-digit OTP is printed to the server console **and** shown in the UI inside a clearly marked
**DEV MODE** banner (enabled by `ALLOW_DEV_OTP="1"` in `.env.example` — **remove it on any real
deployment**; it echoes OTP codes in API responses).

### First login (seeded admin)

| What | Value |
|---|---|
| Admin mobile | `+919876543210` (from `ADMIN_MOBILE` in `.env`) |
| Login | `/login` → enter `9876543210` → OTP appears in the DEV banner → verify |
| Or register | Any new 10-digit mobile at `/register` (OTP → verify → session) |

Seed data: **4 districts · 10 centers · ~70 athletes · 4 videos each**, including a deliberate
score tie in Chennai's Anna Nagar center (to exercise dense ranking).

---

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `file:./dev.db?connection_limit=1` | Prisma datasource. `connection_limit=1` is the recommended single-writer setting for SQLite. |
| `SESSION_SECRET` | *(none — required)* | HS256 secret for JWT session cookies. Must be ≥ 32 chars; signing throws and verification fails closed when missing/short (no fallback). Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Rotating it invalidates all sessions. |
| `WHATSAPP_PROVIDER` | `dev` | `dev` \| `meta` \| `twilio`. **Production fails closed**: must be explicitly `meta`/`twilio` (or `dev` **plus** `ALLOW_DEV_OTP="1"`); unknown/missing values throw. |
| `ALLOW_DEV_OTP` | *(unset)* | `"1"` = OTP codes are echoed in API responses / DEV banner (local demo + e2e only), and is required for `WHATSAPP_PROVIDER="dev"` under `next start`. **Never set on a real deployment.** |
| `TRUST_PROXY` | *(unset)* | Unset → forwarded headers ignored, all clients share one `unknown` rate-limit bucket (fail closed). `"1"` → use the **last** `X-Forwarded-For` hop (appended by *your* proxy) or `x-real-ip` as the client IP. |
| `AUTH_RESPONSE_FLOOR_MS` | `1200` | Anti-enumeration timing floor: every register/login success waits at least this long so response time cannot reveal whether a number is registered. `0` disables. |
| `ADMIN_MOBILE` | `+919876543210` | Mobile of the seeded `ADMIN` account. |
| `META_WHATSAPP_TOKEN` | — | Meta Cloud API token (for `meta`). |
| `META_WHATSAPP_PHONE_NUMBER_ID` | — | Sender phone-number ID (for `meta`). |
| `META_WHATSAPP_TEMPLATE` | `athlete_otp` | Approved **authentication** template name. |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` | — | Twilio credentials (for `twilio`; missing → clear config error). |
| `TWILIO_WHATSAPP_FROM` | — | Twilio WhatsApp sender, e.g. `whatsapp:+17372212163` (scheme exactly once; **no sandbox default**; missing → clear config error). |
| `TWILIO_CONTENT_SID` | — | **Required** approved Twilio Content Template SID (`HX…`; variable `{{1}}` = OTP); messages sent via `contentSid` + `contentVariables`, no `body`. |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | Public origin (links / origin checks). |
| `SCORE_WEIGHT_SPRINT/JUMP/PLANK/AGILITY` | `1` each | Total-score weights (equal by default). |

---

## Switching the WhatsApp provider

### → Meta (WhatsApp Cloud API)

1. Create a Meta app at <https://developers.facebook.com> with the **WhatsApp** product enabled.
2. From *WhatsApp → API Setup*, copy the **temporary/permanent token** → `META_WHATSAPP_TOKEN`.
3. Copy the **Phone number ID** → `META_WHATSAPP_PHONE_NUMBER_ID`.
4. Create an **authentication template** (Message templates → New → *Authentication*) whose first
   body parameter is the OTP, e.g. `Your Athlete Portal code is {{1}}, valid for {{2}} minutes.`
   Submit it for approval (usually minutes).
5. Set `META_WHATSAPP_TEMPLATE` to the template name (default `athlete_otp`).
6. Set `WHATSAPP_PROVIDER=meta` and restart.

### → Twilio WhatsApp (production-grade, Approved Content Template)

**Production (recommended):** a real WhatsApp Business sender + an **approved Content
Template**. NOT sandbox free-form. Messages are sent with `contentSid` + `contentVariables`,
**no `body`**:

```js
client.messages.create({
  from: TWILIO_WHATSAPP_FROM,            // whatsapp:+17372212163 (scheme exactly once)
  to:   `whatsapp:${e164}`,              // whatsapp:+91XXXXXXXXXX (scheme exactly once)
  contentSid: TWILIO_CONTENT_SID,        // HX… approved template
  contentVariables: JSON.stringify({ "1": otp }),   // variable {{1}} = OTP code
});
```

1. Create a **Twilio WhatsApp Business sender** (not the sandbox number). Set
   `TWILIO_WHATSAPP_FROM=whatsapp:+17372212163`.
2. Copy **Account SID** (`AC…`) → `TWILIO_ACCOUNT_SID`, **Auth Token** → `TWILIO_AUTH_TOKEN`.
3. Create an **approved Twilio Content Template** (*Content → Content Templates*):
   - **Authentication** template is recommended for OTP (Twilio approves these fastest); body
     must place the code in variable **`{{1}}`**, e.g. `{{1}} is your Athlete Portal code.`
   - `TWILIO_CONTENT_SID` (`HX…`) → the template SID. Variable key **`"1"`** maps to `{{1}}`.
4. Set `WHATSAPP_PROVIDER=twilio`, fill all four `TWILIO_*`, and **restart** (env is read at
   boot; `instrumentation.ts` validates config at startup, fail-closed).
5. **Verify delivery:** `npm run test:whatsapp -- +91XXXXXXXXXX` sends a real test OTP via your
   configured provider, prints the Twilio **message SID** + **status**, polls status once after
   3 s, and prints `errorCode` on failed/undelivered. The OTP is never printed. (Sandbox mode,
   if you use it for testing, still needs `TWILIO_CONTENT_SID` + a sandbox-approved recipient.)

**Missing env → clear config error, no silent fallback to `dev`.** Sent ONLY after Twilio
returns a message SID; on any failure the dangling OTP is deleted and **rate-limit quota is
not burned**. Twilio error codes logged server-side: `63016` (free-form outside template → use
`contentSid`), `63007` (sender/channel not found), `63015` (recipient not in sandbox allowlist),
`63049` (template/marketing rejected), `21608`/`21211` (bad number), `20003` (bad credentials);
UI always gets a friendly generic error. **OTP is never logged or returned.**

### → dev (default)

No credentials. OTP is logged as `[DEV MODE · WhatsApp] OTP for +91… : 123456` **and** returned
to the browser for the DEV banner. **Never use `dev` in production** — anyone could read codes.

---

## How it works

### Flow diagram

```
┌────────────┐  register (name, mobile, district, center)
│  /register │ ─────────────────────────────────────────┐
└────────────┘                                          ▼
                                      ┌──────────────────────────────────┐
                                      │ POST /api/auth/register          │
                                      │ • zod validation                 │
                                      │ • center ∈ district check        │
                                      │ • TX: send policy + issue OTP    │
                                      │   (details ride on OtpCode.      │
                                      │    payload — NO participant row  │
                                      │    is written before OTP proof)  │
                                      │ • hash OTP (sha256+salt), 5 min  │
                                      │ • rate limits (30s / 5 per hour) │
                                      │ • WhatsAppProvider.sendOtp()     │
                                      └───────────────┬──────────────────┘
                                                      ▼
┌────────────┐  enter mobile   ┌──────────────────────────────────┐
│   /login   │ ───────────────►│ POST /api/auth/login             │
└────────────┘                 │ • identical message/shape/timing │
       ▲                       │   as register (no enumeration)   │
       │                       │ • sends ONLY if registered+OK    │
       │                       └───────────────┬──────────────────┘
       │                                       ▼
       │                       ┌──────────────────────────────────┐
       │  DEV banner OTP /     │ POST /api/auth/verify            │
       │  real WhatsApp  ◄─────│ • newest unconsumed OTP           │
       │                       │ • constant-time compare          │
       │                       │ • expiry · 5 attempts · single-use│
       │                       │ • NOW creates/updates the         │
       │                       │   participant (ATH-<CODE>-<seq>   │
       │                       │   allocated in this transaction)  │
       │                       │ • sets httpOnly JWT session cookie│
       │                       └───────────────┬──────────────────┘
       │                                       ▼
┌──────┴───────┐   ┌──────────────┐   ┌─────────────────────┐
│  /districts  │──►│ /districts/id│──►│ /centers/id         │
│  (cards +    │   │ (centers)    │   │ (participants,      │
│   counts)    │   └──────────────┘   │  search + sort)     │
└──────────────┘                      └──────────┬──────────┘
                                                 ▼
                                      ┌─────────────────────┐
                                      │ /participants/id    │
                                      │ 4 video cards +     │
                                      │ modal player, scores,│
                                      │ radar/bar chart,     │
                                      │ center/district/     │
                                      │ overall dense ranks, │
                                      │ percentile, top-10   │
                                      └─────────────────────┘
```

### Routes

| Route | Auth | Description |
|---|---|---|
| `/` | — | Redirects to `/districts` (signed in) or `/login` |
| `/register` | public | Register → WhatsApp OTP → session |
| `/login` | public | Mobile → WhatsApp OTP → session |
| `/districts` | any | District cards with center/athlete counts |
| `/districts/[id]` | any | Centers of a district |
| `/centers/[id]` | any | Participants table/cards + **search & sort** + *4 Videos* folder button |
| `/participants/[id]` | any | Result & ranking view (also accepts `ATH-CHN-00012` style IDs) |
| `POST /api/auth/{register,login,verify,logout}` | mixed | JSON API, consistent `{ ok, data \| error }` envelope |

`middleware.ts` protects the browsing area (redirects anonymous users to `/login?next=…`) and
bounces signed-in users away from `/login`/`/register`.

### Roles (kept deliberately simple)

- **ADMIN** — the participant whose mobile equals `ADMIN_MOBILE`. Browses everything and sees
  **full mobile numbers** everywhere.
- **PARTICIPANT** — browses the whole hierarchy and all rankings; **mobile numbers are masked**
  (`+91 98****1234`) for everyone except themselves.

Role lives in the JWT (7 days); logout revokes every outstanding session immediately
(`sessionVersion`), and re-login picks up role changes.

---

## Scoring (`lib/scoring.ts`)

Each raw metric is **linearly normalized to 0–100** against documented benchmarks and clamped:

| Metric | Unit | Best (=100) | Worst (=0) | Direction |
|---|---|---|---|---|
| Sprint (100 m) | s | **11.0** | **18.0** | lower is better |
| Jump (standing broad jump) | cm | **240** | **100** | higher is better |
| Plank hold | s | **300** | **30** | higher is better |
| Agility / shuttle run | s | **12.0** | **20.0** | lower is better |

```
higher-is-better: score = clamp((value − worst) / (best − worst)) × 100
lower-is-better : score = clamp((worst − value) / (worst − best)) × 100
```

**Total** = weighted average of the four scores (rounded to 1 decimal).
Weights are **equal (1:1:1:1)** by default and configurable via `SCORE_WEIGHT_*` env vars —
e.g. `SCORE_WEIGHT_SPRINT=2` doubles the sprint contribution.

## Ranking (`lib/ranking.ts`)

- **Eligible** only when all 4 videos are `Completed` **with** a recorded metric.
  Otherwise the athlete shows **“Not ranked yet”** with the reason (pending / under review /
  incomplete).
- **Dense ranking**: equal totals share a rank; the next distinct total gets `rank + 1`
  (e.g. `1, 1, 2, 3`).
- **Percentile** = `round(100 × (N − count(scores strictly greater)) / N)` — ties share a value,
  top = 100.
- The page shows **rank in center**, **rank in district**, **overall rank**, totals, percentile,
  and the **center top-10 leaderboard** (gold/silver/bronze medals) with the current athlete
  highlighted — even when outside the top 10.
- Score chart: radar when all four scores exist, bars when some are pending (recharts, client-only
  to avoid hydration mismatches).

---

## Security controls

| Control | Implementation |
|---|---|
| OTP storage | `sha256(salt ‖ code)` with per-OTP random salt; `timingSafeEqual` compare |
| OTP lifetime | 5 minutes (`expiresAt`) |
| OTP attempts | max 5, then the code is consumed |
| Single-use | consumed atomically via `updateMany … where consumedAt: null` |
| Resend cooldown | 30 s (cleared after a **successful** verification) |
| Per-number rate | max 5 OTP sends / hour (counted over all rows — cannot be bypassed) |
| Per-IP rate | in-memory sliding window (`lib/rate-limit.ts`, Redis-swappable interface); client IP from `X-Forwarded-For` **only** when `TRUST_PROXY="1"` (otherwise one shared `unknown` bucket) |
| Enumeration | register + login share one code path: byte-identical message, identical response shape, identical DB work, and a timing floor (`AUTH_RESPONSE_FLOOR_MS`, default 1200 ms); policy blocks answer **429 on both endpoints** (state is derived from OTP rows created for every mobile, so it cannot distinguish registered from unregistered) |
| Session | jose HS256 JWT, 7 d, cookie `app_session`: httpOnly · SameSite=Lax · Secure (prod) |
| Session revocation | `sessionVersion` claim is checked against the DB on every request; logout increments it, killing **all** outstanding cookies for that athlete; dead sessions redirect to `/login?expired=1` |
| Open redirect | `next` is parsed and origin-checked by `isSafeNextPath()` (rejects `//host`, backslashes, control chars) on server **and** client |
| CSRF | SameSite=Lax + Origin/Referer host check on every mutation |
| Validation | zod on every input (Unicode-aware names); center must belong to the submitted district (DB-checked) |
| IDs | unique `participantId` + unique `mobile` at DB level; ID allocated **inside** the verify transaction (register performs no participant writes) |
| WhatsApp provider | fails closed: production requires explicit `meta`/`twilio`; `dev` requires `ALLOW_DEV_OTP="1"`; unknown/missing values throw; provider fetches have a 10 s timeout |
| Route protection | `middleware.ts` (edge) + per-page server checks |

---

## Project structure

```
app/                     # App Router: pages, API routes, error boundary + not-found
  (portal)/              # authenticated browsing area (layout + header)
  api/auth/              # register | login | verify | logout (consistent envelope)
components/              # UI: shadcn-style kit (ui/), forms, cards, chart, leaderboard
lib/                     # auth, otp, whatsapp/{dev,meta,twilio}, id-generator,
                         # scoring, ranking, rate-limit, validation, errors, data, csrf
prisma/                  # schema.prisma + seed.ts
e2e/                     # Playwright journeys
tests/unit/              # Vitest unit + integration tests
scripts/                 # screenshots.ts, generate-posters.mjs
PLAN.md · BUGS.md        # architecture plan & bug-hunt log
```

---

## Testing

```bash
npm run typecheck        # tsc --noEmit (strict)
npm run lint             # eslint (next/core-web-vitals)
npm test                 # Vitest (108 tests in 11 files): OTP policy, ID generation + concurrency,
                         #   scoring, dense-ranking ties, rate limits, CSRF, sessions +
                         #   revocation, open-redirect guard, Unicode names, zod
npm run build            # prisma generate + next build
npm run test:e2e         # Playwright: build + start on :3100, desktop & mobile projects:
                         #   register → OTP(dev) → logout → login → district → center
                         #   → search → folder → results/ranking → chart → video modal
                         #   → breadcrumbs; plus security/roles tests; fails on console errors
npm run screenshots      # visual verification at 1280×800 and 390×844 → ./screenshots
```

> Run `npm run db:reset` (or `npm run db:push && npm run db:seed`) once before
> `test:e2e` / `screenshots` (and start the app for `screenshots`, e.g. `npm run dev`).

### npm scripts

| Script | What it does |
|---|---|
| `dev` | Next dev server |
| `build` | `prisma generate` + `next build` |
| `start` | Production server |
| `lint` / `typecheck` | ESLint / TypeScript |
| `test` / `test:watch` | Vitest unit+integration tests |
| `test:whatsapp` | Real delivery test: `npm run test:whatsapp -- +91XXXXXXXXXX` (needs `WHATSAPP_PROVIDER=twilio` + full Twilio config incl. `TWILIO_CONTENT_SID`); prints provider, Twilio message SID + status, polls once after 3 s, prints `errorCode`; never prints the OTP or secrets |
| `test:e2e` | Playwright (builds, serves on :3100, desktop + mobile projects) |
| `db:push` / `db:seed` / `db:reset` | Schema sync / sample data / wipe + reseed |
| `screenshots` | Playwright screenshot walkthrough with console-error assertion |

---

## Running on PostgreSQL

The schema is Postgres-compatible by design (no SQLite-only features):

1. In `prisma/schema.prisma` change `provider = "sqlite"` → `"postgresql"`.
2. Set `DATABASE_URL="postgresql://user:pass@host:5432/athletes"` (drop the
   `connection_limit=1` parameter — that's a SQLite tuning knob).
3. Run `npx prisma migrate dev --name init` instead of `db:push`.
4. `role` / `type` / `status` are `String` columns validated by zod/TS unions (SQLite has no
   enums); on Postgres you may promote them to native `enum` types without other changes.

---

## Assumptions

1. **`dev` provider is the default** so the app runs with zero credentials; it is inherently
   insecure (the OTP reaches the browser) and must never be used in production.
2. **No participant row is written until the OTP is proven.** Register carries the details as
   JSON on `OtpCode.payload`; `POST /api/auth/verify` creates the participant (allocating
   `ATH-<DISTRICTCODE>-<seq>` inside that transaction) or updates an existing one. Abandoned
   registrations consume no ID sequence numbers and can never overwrite pending/verified details.
   Login (which sends no payload) requires an existing participant and behaves like a login.
3. **Register and login replies are deliberately identical** — same message, response shape, DB
   work and timing floor (`AUTH_RESPONSE_FLOOR_MS`) whether or not the number is registered — to
   prevent mobile-number enumeration. Rate-limit/cooldown policy blocks answer **429 with an
   accurate message on both endpoints** (the state is derived from OTP rows, which exist for
   every mobile either way, so it never distinguishes registered from unregistered).
4. **All verify failures share one generic message** ("Invalid or expired code…") — attempt
   counters are enforced but not displayed, again to avoid leaking state.
5. **A successful verification clears the 30 s resend cooldown**, so the natural
   register → verify → logout → login journey works immediately (hourly caps still apply).
6. **Seed metrics are realistic sample values**; benchmark constants (11.0 s / 240 cm / 300 s /
   12.0 s) are documented placeholders a real program would calibrate per age group.
7. **Sessions are stateless JWTs plus a lightweight `sessionVersion` counter** (no `Session`
   table): logout increments the counter on the participant row, so `getSession()` invalidates
   every outstanding cookie for that athlete immediately; token expiry (7 d) covers everything
   else. No per-request DB write beyond the existing participant lookup.
8. **Ranking loads all participants + videos in two queries** (fine for thousands of rows at
   district scale); a materialized `totalScore` column is the documented scaling step.
9. **Sample video**: one local placeholder clip (`public/videos/sample.mp4`) plays for all four
   assessments; posters are generated PNGs (`scripts/generate-posters.mjs`).
10. **Light theme only**; accessibility follows mobile-first, keyboard-visible focus, labelled
    controls, skip-link and reduced-motion awareness.
11. **Seed is deterministic** (seeded PRNG) so rankings/leaderboards are stable across `db:reset`.
12. No CAPTCHA on OTP send — abuse is limited to 5/hour/number + per-IP limits.

## Known limitations

- Dense ranking inherently loads **all participants + videos** (two queries) for every participant
  view; a materialized `totalScore` column + pre-aggregated scopes are the documented scaling step
  (fine at district scale, i.e. thousands of rows).
- Anti-enumeration timing is a **floor**, not perfect: a WhatsApp provider that takes *longer*
  than `AUTH_RESPONSE_FLOOR_MS` on the send path, or an outage (→ 502 on the sending path only),
  can still reveal registration status. Registering `meta`/`twilio` with a fast provider and
  keeping the floor above its p95 send time closes most of the gap.
- OTP resend policy is per-number/per-IP in memory; multi-instance deployments should plug a
  Redis implementation into `RateLimiter` (`lib/rate-limit.ts`). Behind a load balancer set
  `TRUST_PROXY="1"` or every client shares one bucket.
- `ALLOW_DEV_OTP="1"` (needed by the local demo and the e2e suite) echoes OTP codes in API
  responses — it must never be set on a real deployment.
- Video files are placeholders; real uploads would need object storage + virus scanning.
- `role` changes require re-login (role is cached in the JWT) — logout does invalidate old
  sessions instantly via `sessionVersion`.
