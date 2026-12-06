# PLAN — Athlete Performance Portal (WhatsApp OTP track)

## 1. Goal
A production-quality portal to manage athletes across Districts → Assessment Centers → Participants,
each with 4 standardized assessment videos (Sprint, Jump, Plank, Agility/Shuttle Run), with
WhatsApp-OTP authentication, scoring, and dense ranking.

## 2. Architecture

```
Browser (mobile-first, Tailwind + shadcn/ui-style components)
   │  fetch JSON (same-origin, SameSite=Lax httpOnly JWT cookie)
   ▼
Next.js 14 App Router
 ├─ middleware.ts            route protection (jose verify, edge-safe)
 ├─ app/api/auth/*           route handlers → consistent { ok, data | error } envelope
 ├─ app/**/page.tsx          server components (data via Prisma directly, no N+1)
 └─ components/*             client islands (forms, chart, modal player)
        │
        ▼
   lib/  (pure + thin DB wrappers)
   ├─ auth.ts, session-token.ts  JWT issue/verify, sessionVersion check, cookie handling
   ├─ otp.ts                 pure OTP policy (expiry, attempts, cooldown, rate) + Prisma store
   ├─ whatsapp/              WhatsAppProvider interface → meta | twilio | dev
   ├─ id-generator.ts        transactional per-district counter → ATH-<CODE>-<00000>
   ├─ scoring.ts             documented min/max benchmarks → 0-100 + weighted total
   ├─ ranking.ts             dense ranking, percentile, leaderboards (pure)
   ├─ rate-limit.ts          RateLimiter interface + in-memory impl (Redis-swappable)
   ├─ validation.ts          zod schemas for every input
   ├─ errors.ts              consistent API error format
   └─ prisma.ts              singleton client
        │
        ▼
   Prisma + SQLite (schema written to be Postgres-compatible; db push)
```

### Error envelope (all mutations / auth APIs)
- Success: `{ "ok": true, "data": { ... } }`
- Failure: `{ "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details"?: ... } }`
- HTTP status matches (400/401/403/409/429/500). Generic messages on auth paths (no user enumeration).

## 3. Data model (prisma/schema.prisma)

| Model        | Key fields                                                                 | Notes |
|--------------|----------------------------------------------------------------------------|-------|
| District     | id, code (unique), name                                                    | 4 seeded (TN) |
| Center       | id, name, districtId → District                                            | 2-3 per district |
| Participant  | id, participantId (unique, `ATH-<CODE>-<5 digits>`), name, mobile (unique E.164), role, verified, districtId, centerId | Mobile uniqueness at DB level |
| Video        | id, participantId, type (SPRINT/JUMP/PLANK/AGILITY), url, poster, metricValue, unit, status (Completed/Pending/Under Review) | unique(participantId, type) |
| OtpCode      | id, mobile, codeHash, salt, expiresAt, attempts, consumedAt, createdAt     | hashed OTP, single-use |
| IdSequence   | districtCode (PK), seq                                                      | concurrency-safe counter |

- `role`, `type`, `status` are `String` columns validated by zod/TS unions (Prisma enums are
  not available on SQLite; would become native enums on Postgres — documented in README).
- Indexes: Participant(districtId), Participant(centerId), Video(participantId),
  OtpCode(mobile, createdAt), OtpCode(mobile, consumedAt).

## 4. Routes

| Route                    | Auth  | Purpose |
|--------------------------|-------|---------|
| `/`                      | public| Redirect: → `/districts` if session else `/login` |
| `/register`              | public| Register form → WhatsApp OTP → session |
| `/login`                 | public| Mobile → WhatsApp OTP → session |
| `/districts`             | any   | District cards with center/participant counts |
| `/districts/[id]`        | any   | Centers in district |
| `/centers/[id]`          | any   | Participants table/cards + search + sort + folder button |
| `/participants/[id]`     | any   | 4 video cards, scores, radar chart, ranks, center leaderboard |
| `POST /api/auth/register`| public| Validate + issue OTP only — details ride on `OtpCode.payload`; **no participant write** until verify |
| `POST /api/auth/login`   | public| Send OTP (only if registered+verified; byte-identical generic response otherwise) |
| `POST /api/auth/verify`  | public| Verify OTP (5 min, 5 attempts, single-use) → creates/updates participant + session cookie |
| `POST /api/auth/logout`  | any   | Clear session |

Middleware protects `/districts`, `/centers`, `/participants` (+ non-public paths);
authenticated users are bounced off `/login` & `/register`.

## 5. Security decisions
- OTP: SHA-256(salt‖code) with per-OTP random salt, `timingSafeEqual` compare, 5 min expiry,
  max 5 verify attempts (OTP consumed on final failure), single-use (`consumedAt`).
- Cooldowns/limits: 30 s resend cooldown (cleared on successful verification so the
  register→login e2e/real flow works), max 5 OTP sends/hour/mobile (DB-enforced),
  per-IP in-memory limiter (interface ready for Redis); client IP from `X-Forwarded-For`
  **only** when `TRUST_PROXY=1` (last hop), otherwise a shared `unknown` bucket (fail closed).
- Session: jose HS256 JWT, 7 d, cookie `app_session` — httpOnly, SameSite=Lax, Secure in prod,
  path `/`. Route protection in middleware (edge) + server-component checks.
  **Revocation**: `sessionVersion` claim checked against the DB on every request; logout
  increments it (kills all outstanding cookies); dead sessions → `/login?expired=1`.
  Signing throws when `SESSION_SECRET` is missing/<32 chars; verification fails closed.
- Anti-enumeration: register + login share one `issueAndSend` path — byte-identical message,
  identical response shape/DB work, timing floor `AUTH_RESPONSE_FLOOR_MS` (default 1200 ms);
  policy blocks answer 429 on both endpoints; `devOtp` only when `ALLOW_DEV_OTP=1` AND
  provider `dev`.
- Registration writes **nothing** until OTP proof: details ride on `OtpCode.payload`;
  participant + `ATH-<CODE>-<seq>` ID are created inside the verify transaction.
- WhatsApp provider fails closed: prod requires explicit `meta`/`twilio` (or `dev` +
  `ALLOW_DEV_OTP=1`); unknown/missing throws; fetches have a 10 s timeout.
- Open redirects: `next` validated by `isSafeNextPath()` (parses against a same-origin base;
  rejects `//host`, backslashes, control chars) in `verifySchema` and both auth forms.
- CSRF: SameSite=Lax cookie + Origin/Referer host check on every mutation handler.
- Zod validation on every input (Unicode-aware names); center must belong to submitted district
  (DB-verified).
- Admin: participant with `role=ADMIN`, mobile = `ADMIN_MOBILE` env (seeded).

## 6. Scoring (lib/scoring.ts) — documented benchmarks
Linear normalization to 0–100, clamped:

| Metric            | Unit | Best (=100) | Worst (=0) | Direction |
|-------------------|------|-------------|------------|-----------|
| Sprint (100 m)    | s    | 11.0        | 18.0       | lower     |
| Jump (broad jump) | cm   | 240         | 100        | higher    |
| Plank             | s    | 300         | 30         | higher    |
| Agility shuttle   | s    | 12.0        | 20.0       | lower     |

Total = weighted average, equal weights by default, configurable via
`SCORE_WEIGHT_SPRINT|JUMP|PLANK|AGILITY` env vars.

## 7. Ranking (lib/ranking.ts)
- A participant is ranked only when all 4 videos are `Completed` with a metric value;
  otherwise shown as "Not ranked yet".
- Dense ranking: equal totals ⇒ equal rank, next distinct score gets rank+1 (1,1,2,3…).
- Percentile = `round(100 × (N − count(strictly greater scores)) / N)` (top = 100).
- Outputs: rank in center, rank in district, overall rank, N totals, center top-10 leaderboard
  with current participant highlighted, medals for top 3.

## 8. Task checklist
- [x] P0 Scaffold: package.json, tsconfig, Tailwind, Next config, ESLint, Vitest, Playwright, env
- [x] P0 PLAN.md (this file)
- [x] P1 Prisma schema + seed (4 districts, 2–3 centers each, 5–10 participants/center, videos)
- [x] P2 lib core: errors, validation, prisma, session/auth, otp, whatsapp providers (meta/twilio/dev),
       rate limit, id-generator, csrf
- [x] P2 API routes: register / login / verify / logout
- [x] P3 UI kit (shadcn-style), layout, breadcrumbs, skeletons, empty + error states
- [x] P3 Pages: /login, /register, /districts, /districts/[id], /centers/[id]
- [x] P4 /participants/[id]: video cards + modal player, chart, ranks, leaderboard
- [x] P5 Unit tests (OTP policy, ID gen, scoring, ranking ties, rate limit, validation)
- [x] P5 Playwright e2e: register → OTP(dev) → login → district → center → participant → ranking
- [x] P6 Gates: typecheck && lint && build && test && test:e2e
- [x] P7 Bug-hunt reviewer agent → BUGS.md → fixes → re-run gates (until zero open) —
       round 1 (18 findings) → round 2 second-pass review (18/18 verified + R2-001) →
       round 3 fix (R2-001 soft-404, no route-level loading.tsx) + re-verification
- [x] P8 Manual verification via Playwright screenshots (desktop + mobile), console errors = 0
- [x] P9 README (setup <5 min, env vars, Meta/Twilio switch, flow diagram, scoring, assumptions)

## 9. Milestone gate rule
After every milestone: `npm run typecheck && npm run lint && npm run build` must pass
before moving on; after P5: `npm test && npm run test:e2e` must pass too.
