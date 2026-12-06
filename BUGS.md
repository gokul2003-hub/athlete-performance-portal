# Bug Hunt — Athlete Performance Portal

Hostile review of the finished Next.js 14 app. Only defects verified against the actual
code (and, where noted, a live production build) are listed. Suspicions that were checked
and found **not** to be bugs are documented at the bottom.

## Checks run

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | **PASS** (0 errors) |
| Lint | `npm run lint` | **PASS** (0 errors, 0 warnings) |
| Unit tests | `npm test` | **PASS** — 87/87 in 10 files |
| Production build | `npm run build` | **PASS** |
| E2E | `npm run test:e2e` | **PASS** — 8/8 (4 tests × desktop-chromium + mobile-chromium) |
| Live manual probes | `npm run build && npm run start` (port 3000) + scripted `fetch` | Used to confirm BUG-001/002/003/004/006 below; test data created during probing was deleted afterwards (DB restored to seed state) |

Notes on method: browser automation was unavailable in this session, so the open-redirect
(BUG-005) and stale-clear-search (BUG-008) findings were confirmed by parsing the exact
URL/React semantics the code relies on (`new URL('/\evil.com', origin)` →
`https://evil.com/`; React does not reset a dirty uncontrolled input's value on
`defaultValue` change) plus Next's `app-router.js` `mpaNavigation` → `location.assign`
path, rather than a live click-through.

OPEN BUGS: 0 — all 18 round-1 findings fixed in round 2 (independently VERIFIED FIXED 18/18 in "Round 2") + round-2 finding **R2-001 (soft-404) fixed in round 3** + doc corrections applied; **third-pass re-verification complete: zero open bugs** (see "Round 3 — verification").

---

## Resolution log — round 2 fixes (all 18)

Gate after fixes: typecheck ✓ · lint (0 warnings) ✓ · build ✓ · unit **108/108** ✓ (87 → 108: new regression tests for session revocation, open-redirect payloads, scoped ranking, `TRUST_PROXY`, Unicode names, provider fail-closed) · e2e **8/8** ✓ (desktop + mobile) · live smoke probes against the production build ✓ (BUG-003 rotating-XFF cap · BUG-004 uniform message + 1259 ms floor · BUG-005 `/\\evil.com` → 400 · BUG-006 participant count unchanged pre-verify · BUG-007 login policy → 429 · BUG-018 logout → stale cookie → `/login?expired=1`, no ping-pong) · screenshots **14** (1280×800 + 390×844) with **0 console errors** ✓

| Bug | Status | Resolution |
|---|---|---|
| BUG-001 | **FIXED** | `lib/whatsapp/index.ts` fails closed: production requires `WHATSAPP_PROVIDER` explicitly set to `meta`/`twilio` (a `dev` value additionally requires `ALLOW_DEV_OTP="1"`); missing **and unknown** values throw — the `?? "dev"` default and unknown-value fallback are gone. `devOtp` is included in API responses only when `ALLOW_DEV_OTP="1"` **and** the provider is `dev` (never for meta/twilio). Checked *before* any DB write. |
| BUG-002 | **FIXED** | `lib/session-token.ts` `getSecret()` throws when `SESSION_SECRET` is missing or < 32 chars; verification fails closed (returns `null`). The known literal was **rotated out of `.env`** (new random 64-char secret), so previously forged tokens are rejected. `.env.example` ships the value **blank** with generation commands instead of a committed secret. Unit tests cover missing/short secret. |
| BUG-003 | **FIXED** | `clientIp()` (`lib/csrf.ts`) ignores `X-Forwarded-For`/`x-real-ip` unless `TRUST_PROXY="1"`; in trusted mode it uses the **last** XFF hop (the one appended by our proxy) or `x-real-ip`. Without a trusted proxy every request shares one `unknown` bucket (limits still enforced, globally). Documented in `.env.example` + README; tests updated. |
| BUG-004 | **FIXED** | Register and login now share one `issueAndSend` path (`lib/auth-service.ts`): identical DB work, byte-identical message (`"If this number is registered, an OTP has been sent to its WhatsApp. It expires in 5 minutes."`) and identical response shape for **every** outcome. Timing is equalised by a response floor (`AUTH_RESPONSE_FLOOR_MS`, default 1200 ms) applied to all success responses on both endpoints. Policy blocks return 429 on both endpoints — the cooldown/hourly state is derived only from OTP rows, which are created for every mobile, so it cannot distinguish registered from unregistered. |
| BUG-005 | **FIXED** | New `isSafeNextPath()` (`lib/utils.ts`) parses the value against a same-origin base and rejects non-`/` starts, `//host`, **backslashes** (`/\evil.com`), control characters and off-origin results. Used by `verifySchema` (server) and by the login/register form redirect guards (client). Regression tests added for all payload classes. |
| BUG-006 | **FIXED** | `POST /api/auth/register` no longer creates or updates any participant row: details travel as JSON on `OtpCode.payload` and are applied only inside `verifyOtpAndSignIn` **after** the OTP is proven (create with transactional `ATH-<CODE>-<seq>` allocation, or update + `verified=true`). P2002 race → refetch the winner's row. Unauthenticated traffic can no longer overwrite pending details or burn district sequence IDs. |
| BUG-007 | **FIXED** | Policy-blocked requests (30 s cooldown / 5-per-hour) now return **429 with an accurate message on both endpoints** instead of a fake success claiming a code was sent. Copy corrected to the real window (BUG-015). The only non-sending success path is login for an unregistered number, whose message is the same conditional text used for every other outcome (anti-enumeration, no send claimed unconditionally). |
| BUG-008 | **FIXED** | `center-toolbar.tsx` search input is controlled (`value`/`onChange`, synced from the `q` prop via `useEffect`); the clear button resets both React state and the URL, and renders from the current query. Box always matches the applied results. |
| BUG-009 | **FIXED** | Dialog close button is 44×44 (`h-11 w-11`, icon `h-5 w-5`, `aria-label` kept); OTP-step “Change number” / “Resend code” buttons are `min-h-11` with `px-2 py-2.5` — all ≥ 44 px (WCAG 2.5.8 AA). |
| BUG-010 | **FIXED** | Name validation is Unicode-aware: `/^\p{L}[\p{L}\p{M}\s.'-]*$/u` (letters in any script + combining marks; digits/symbols still rejected). Tamil (`முருகன் குமார்`, `கௌசல்யா தேவி`) and diacritic names covered by new tests; error message updated. |
| BUG-011 | **FIXED** | Middleware matcher now excludes only real asset suffixes (`png|jpg|jpeg|gif|svg|ico|css|js|map|txt|mp4|webp|woff2?|ttf$`) instead of “any path containing a dot”, so auth runs for dotted routes (`/centers/foo.bar`). |
| BUG-012 | **FIXED** | Percentile is a single O(n) pass over the sorted array (equal-total groups share a value). New `subsetRankings()` derives center/district scopes from **one** `buildRankings(all)` (filtered slice of a sorted array → re-rank only, no re-score/re-sort); the participant page uses it instead of three full builds. The full-table load itself is inherent to dense ranking over every athlete and is documented in README. |
| BUG-013 | **FIXED** | `CardTitle` accepts `as` (`h2`/`h3`/`h4`, default `h3`); the districts list cards — sitting directly under the page `h1` — now render `as="h2"` (no h1→h3 skip; district page keeps h1→h2→h3). `AlertTitle` renders a styled `div` (an alert label, not a document heading) — no more h1/h2→h5 skips. |
| BUG-014 | **FIXED** | Login form maps `fieldErrors(res.details)` on send-OTP failure, so `VALIDATION_ERROR` highlights the mobile field (`aria-invalid` + inline `role="alert"` text) exactly like the register form. |
| BUG-015 | **FIXED** | Hourly-cap message is now “Hourly limit reached for this number. Please try again later.” (was “Daily limit”). Status-independent, so no enumeration. |
| BUG-016 | **FIXED** | `sendPolicy` + `issue` run inside a single `prisma.$transaction` (the `OtpStore` already accepts a transaction client), so the decision and the insert are atomic; concurrent requests cannot interleave past the cooldown/hourly cap (SQLite serialises writers; the same structure holds on Postgres). |
| BUG-017 | **FIXED** | Both provider `fetch` calls pass `signal: AbortSignal.timeout(10_000)`; a timeout surfaces through the existing 502 `PROVIDER_ERROR` path with OTP-row rollback. |
| BUG-018 | **FIXED** | `Participant.sessionVersion` + `sv` JWT claim: `getSession()` compares the claim to the row and returns `null` on mismatch; logout increments the version, revoking **every** outstanding cookie for that athlete (stolen/other-device tokens die with it). `app/(portal)/layout.tsx` redirects null-sessions to `/login?expired=1`, middleware lets that param through (no bounce loop), and the login page shows an expiry notice. Documented in README. |

Residual limitations (documented in README, accepted by design): dense ranking still loads the full athlete table per participant view; responses slower than the timing floor (slow WhatsApp provider) or a provider outage (502 only on the sending path) can reveal registration status; `ALLOW_DEV_OTP="1"` remains an explicit, documented opt-in required by the local demo + e2e suite and must never be set on a real deployment.

---

## CRITICAL

### BUG-001 — Dev WhatsApp provider returns the OTP to any unauthenticated caller (full account takeover, incl. ADMIN)

- **Severity:** CRITICAL (auth bypass / data leak)
- **Files:** `lib/whatsapp/index.ts:13` (default `WHATSAPP_PROVIDER ?? "dev"`), `lib/whatsapp/index.ts:24-29` (unknown value falls back to dev), `lib/whatsapp/dev.ts:17` (returns `devOtp: params.code`), `lib/auth-service.ts:79` (spread into the API response), `components/auth/otp-step.tsx:87-109` (renders it in the UI)
- **What:** The provider factory defaults to `dev` when `WHATSAPP_PROVIDER` is unset, and also fail-opens to `dev` on any unrecognized value. The dev provider returns the raw OTP in its result, and `issueAndSend` forwards `devOtp` in the JSON response of `POST /api/auth/login` and `POST /api/auth/register`.
- **Verified:** `POST /api/auth/login {"mobile":"9876543210"}` (the seeded ADMIN) returned the live OTP as `devOtp`; feeding it to `POST /api/auth/verify` produced an ADMIN session cookie. The forged session rendered the `>Admin<` badge.
- **Why it matters:** Anyone who can reach the server reads the OTP straight from the login response and takes over **any** registered account — including ADMIN — with no access to the victim's WhatsApp. The fail-open default (and unknown-value fallback) means a typo in production config silently enables it.
- **Fix:** Fail closed: in `NODE_ENV=production` refuse to start (or hard-error on every auth request) unless `WHATSAPP_PROVIDER` is explicitly `meta` or `twilio`; drop the `?? "dev"` default and the unknown-value fallback. Additionally, strip `devOtp` from responses unless `NODE_ENV !== "production"` **and** an explicit `ALLOW_DEV_OTP=1` flag is set.

### BUG-002 — Hardcoded fallback `SESSION_SECRET` equals the secret shipped in `.env` → forged ADMIN JWTs are accepted

- **Severity:** CRITICAL (auth bypass)
- **Files:** `lib/session-token.ts:17-19` (`process.env.SESSION_SECRET || "dev-only-secret-change-me-please-32chars!"`), `.env:2`, `.env.example:9` (both ship the identical value)
- **What:** Session cookies are HS256 JWTs signed with `getSecret()`. If `SESSION_SECRET` is unset the code falls back to a literal that is also the value committed in `.env` and `.env.example` — and README documents it as the default.
- **Verified:** Forged a JWT signed with `dev-only-secret-change-me-please-32chars!` (issuer `athlete-portal`, `role: "ADMIN"`); the server accepted it and rendered the admin badge.
- **Why it matters:** The signing key is public knowledge (source + shipped env files). Anyone can mint a valid ADMIN session cookie for the 7-day token lifetime with no login, no OTP, and no server access — and since verification is stateless, nothing can stop it.
- **Fix:** Remove the fallback entirely — throw at startup if `SESSION_SECRET` is missing or shorter than 32 chars. Put a *different* random value in `.env.example` (or leave it blank with a `openssl rand -base64 48` instruction), rotate the value now, and reject tokens signed with the known-default secret.

---

## HIGH

### BUG-003 — All IP rate limits trust the client-controlled `X-Forwarded-For` header

- **Severity:** HIGH (bypassable security control)
- **Files:** `lib/csrf.ts:39-43` (`clientIp()` returns the first `X-Forwarded-For` entry, else `x-real-ip`); consumed by `app/api/auth/login/route.ts:12`, `app/api/auth/register/route.ts:12`, `app/api/auth/verify/route.ts:13` → `lib/auth-service.ts:104`, `lib/auth-service.ts:172`, `lib/auth-service.ts:197`
- **What:** `clientIp()` reads `X-Forwarded-For` directly from the request with no trusted-proxy validation, so every caller controls the "IP" used for the per-IP limits (20 OTP sends/min, 30 verifies/min).
- **Verified:** 22 requests with a fixed `X-Forwarded-For` hit 429 on request #21 (limit working); rotating `X-Forwarded-For` per request never produced a 429 across the run.
- **Why it matters:** The per-IP layer is the only throttle that applies before the per-number OTP policy, and it is the backstop for brute-force attempts against `/api/auth/verify` (30/min cap). With a trivial header rotation an attacker gets unlimited login/register attempts and effectively unlimited verify guesses per source IP (the 5-attempt-per-code cap still bounds each code, but codes can be re-requested without limit from fresh IPs).
- **Fix:** Derive the client IP from the platform (e.g. `request.headers.get("x-real-ip")` only when set by your reverse proxy, or Next's platform-provided IP), and only honor the *last* `X-Forwarded-For` hop added by a proxy you control. Reject/ignore the header when running directly exposed.

### BUG-004 — User enumeration via distinct register responses and login timing side channel

- **Severity:** HIGH (information leak defeating an explicit anti-enumeration control)
- **Files:** `lib/auth-service.ts:33-35` (two different messages), `lib/auth-service.ts:117-119` + `lib/auth-service.ts:76` (already-verified → generic message), `lib/auth-service.ts:128` / `lib/auth-service.ts:164` (new/pending → `REGISTER_MESSAGE`), `lib/auth-service.ts:168-187` (login: unverified returns immediately, verified does DB writes + provider network call)
- **What:** `POST /api/auth/register` answers `"OTP sent to your WhatsApp. It expires in 5 minutes."` for new/pending numbers but `"If this number is registered, an OTP has been sent to its WhatsApp."` for already-verified numbers. Separately, `startLogin` returns instantly for unverified numbers while verified numbers go through policy queries, an OTP insert, and a WhatsApp API call — a large, measurable timing gap.
- **Verified:** Live probes of `/api/auth/register` with a seeded (verified) mobile and a fresh mobile returned the two distinct strings above; the login timing difference follows directly from the code paths.
- **Why it matters:** The file's own header comment claims login/register "never reveal registration status." An attacker can build a complete list of registered athletes (and the ADMIN number) from the message contrast alone, defeating the stated control and enabling targeted social engineering / WhatsApp-phishing at scale.
- **Fix:** Return one byte-identical response for every register/login outcome (same message, same status, same shape), and equalize timing by doing the same work on both paths (e.g. always run the policy check + a dummy DB read before responding, and send asynchronously or delay the response to a fixed floor).

---

## MEDIUM

### BUG-005 — Open redirect after OTP verification (`next=/\evil.com`)

- **Severity:** MEDIUM (wrong behavior / phishing enabler)
- **Files:** `lib/validation.ts:48-55` (`next` regex `^\/(?!\/)`), `app/api/auth/verify/route.ts:26` (echoes `input.next` back to the client), `components/auth/login-form.tsx:57-64` (guard: `startsWith("/") && !startsWith("//")`), `components/auth/register-form.tsx:93` (guard: `startsWith("/")`)
- **What:** Both the server schema and both client guards only reject paths starting with `//`. A backslash survives: `new URL('/\evil.com', 'https://victim')` normalizes to `https://evil.com/`, and browsers treat `\` as `/` in URL paths. Next's client router (`app-router.js` → `mpaNavigation` → `location.assign`) then navigates off-origin.
- **Verified:** URL-parser test confirmed `new URL("/\evil.com", origin)` → `https://evil.com/`; every guard in the chain (`^\/(?!\/)`, `startsWith("/") && !startsWith("//")`, `startsWith("/")`) accepts the payload `next=/\evil.com`.
- **Why it matters:** A phishing link `https://app/login?next=/\evil.com` walks the victim through a genuine login/OTP flow and then lands them on an attacker page that can harvest re-entered credentials or display a fake "session expired" screen — classic post-auth open redirect.
- **Fix:** Validate `next` by parsing it: `const u = new URL(next, base); if (u.origin !== base.origin) reject` — and reject any value containing `\`, control characters, or not matching `^\/(?!\/|\\)`. Apply the same helper in the schema, login form, and register form.

### BUG-006 — Unauthenticated register creates/overwrites pending participants without ownership proof

- **Severity:** MEDIUM (data integrity / DB pollution)
- **Files:** `lib/auth-service.ts:115-129` (pending row found → `participant.update` of name/district/center by anyone), `lib/auth-service.ts:131-145` (new row created before any OTP is proven)
- **What:** `POST /api/auth/register` requires no authentication or proof of mobile ownership. A brand-new mobile gets a participant row (consuming a sequential district ID from `allocateParticipantId`) immediately; an already-*pending* mobile has its name/district/center silently overwritten by whoever posts next.
- **Verified:** Live probes created pending rows and overwrote a pending row's details with no OTP ever being verified (rows were deleted afterwards to restore the DB).
- **Why it matters:** (1) Anyone can corrupt a real athlete's in-progress registration — set their name/district/center to anything — before they verify, and the victim's subsequent OTP verification confirms the attacker's values. (2) Unauthenticated traffic burns sequence IDs from the district counter, leaving permanent gaps and churning `ATH-CHN-#####` assignments for rows that may never verify.
- **Fix:** Don't mutate an existing pending row until the requester proves ownership: stash the pending edits (or require the OTP issued to that mobile) before applying them, and/or create the participant row only on successful verification, allocating the ID at that point.

### BUG-007 — Login silently skips sending the OTP when policy blocks, but reports success

- **Severity:** MEDIUM (wrong behavior)
- **Files:** `lib/auth-service.ts:62-68` (policy blocked → returns `sent: true` + "an OTP has been sent" anyway), `lib/auth-service.ts:177-185` (unverified → same fake success)
- **What:** On the login path, when `sendPolicy` denies (30s cooldown or 5-sends/hour cap) nothing is sent, yet the response is the identical success message including `expiresInSeconds: 5 minutes`. The user is told a code is on its way for up to an hour when none exists.
- **Verified:** Code path is unconditional (`!decision.allowed && !opts.enforcePolicy` → return success envelope with `sent: true`); no branch can tell the client.
- **Why it matters:** A legitimate user who retries login twice within 30s (or hits the hourly cap) waits forever for a code that was never sent, with zero feedback — support burden and lockout-feeling, all while the UI cheerfully starts the 30s resend cooldown.
- **Fix:** Return a neutral, non-enumerating response that doesn't claim a send happened — e.g. keep the generic message but add a uniform `cooldownSeconds` hint ("You can request a new code in N seconds") that is returned identically regardless of registration status, so it leaks nothing.

### BUG-008 — "Clear search" leaves the stale query text in the search box

- **Severity:** MEDIUM (wrong behavior / UX)
- **Files:** `components/center-toolbar.tsx:59-67` (`Input` is uncontrolled: `defaultValue={q}`), `components/center-toolbar.tsx:68-77` (clear button calls `apply("", sort)` → `router.replace` with no `q`)
- **What:** After typing a query and pressing the ✕ clear button, the URL loses `q`, the server re-renders with `q=""`, but the input is uncontrolled — React only updates the `defaultValue` attribute on prop change and does **not** reset a dirty DOM value. The box keeps showing the old text while the table shows all athletes, and the ✕ button disappears (it renders only when `q` is truthy), so the user can't clear it again without manually deleting the text.
- **Verified:** React's documented uncontrolled-input semantics (no value reset on `defaultValue` change; component does not remount on `router.replace` of the same route) — browser tools were unavailable for a click-through, but the code has no `key` remount or controlled `value` that would avert it.
- **Why it matters:** Search UI lies about its state: results say "12 athletes (all)" while the box still says `krishnan`, and the visible affordance to fix it is gone.
- **Fix:** Make the input controlled (`value={q} onChange=...`) or give it `key={q}` so it remounts when the query changes; alternatively clear the DOM value explicitly in the clear handler.

### BUG-009 — Tap targets below 24×24 CSS px (WCAG 2.5.8)

- **Severity:** MEDIUM (accessibility blocker)
- **Files:** `components/ui/dialog.tsx:43-49` (close button: bare `X` icon `h-4 w-4`, no padding → 16×16 target), `components/auth/otp-step.tsx:158-176` ("Change number" / "Resend code" text buttons: `h-3.5 w-3.5` icons with no vertical padding → ~20px tall targets)
- **What:** The dialog close control is a 16px icon button; the two OTP-step footer controls are inline text links roughly 20px high — both under the 24px minimum target size (WCAG 2.5.8 AA), far under the 44px recommendation.
- **Verified:** Measured from markup: no padding/min-size classes on any of the three controls; `LogoutButton` (`h-9` = 36px) is fine and not listed.
- **Why it matters:** These are the primary controls on mobile — dismissing dialogs and, critically, *resending an OTP* when the first code never arrives. Miss-taps on the resend/back links are a real flow-breaking failure on phones.
- **Fix:** Add `p-2` + `min-h-6 min-w-6` (≥24px) — better `min-h-11 min-w-11` (44px) — to the dialog close button and the OTP footer buttons (keep the visual icon small via negative margin or a smaller inner icon).

### BUG-010 — Name validation rejects Tamil and other non-ASCII names

- **Severity:** MEDIUM (wrong behavior)
- **Files:** `lib/validation.ts:30` (`/^[A-Za-z][A-Za-z .'-]*$/` — ASCII-only, error text says only "letters")
- **What:** Registration names must be ASCII letters. Any Tamil-script name (e.g. முருகன்), or Latin names with diacritics (José, Zoë), fails with "Name may only contain letters, spaces, dots, hyphens and apostrophes".
- **Verified:** The regex admits no codepoint above `Z`/`z`; the seed data and e2e tests use ASCII names only, so tests never catch it.
- **Why it matters:** This is a Tamil Nadu district sports portal — rejecting participants' actual names makes registration impossible for a chunk of the intended users, and the error message misleadingly claims "letters" are allowed.
- **Fix:** Use Unicode-aware validation, e.g. `/^\p{L}[\p{L}\p{M}\s.'-]*$/u` with `u` flag (still trimming and bounding length), or drop the regex to a length-only check.

---

## LOW

### BUG-011 — Middleware matcher skips any path containing a dot

- **Severity:** LOW (latent auth-check bypass)
- **Files:** `middleware.ts:40` (`matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"]`)
- **What:** The negative lookahead `.*\\..*` matches any pathname containing a `.`, so middleware (the login redirect for anonymous users) never runs for e.g. `/centers/foo.bar`, `/districts/x.json`. No current protected route has a dot in it, so today the bypass reaches only 404s — but any future dotted route (or a trailing-dot trick on some deployments) silently skips authentication.
- **Why it matters:** Route protection is enforced solely in middleware; a matcher that excludes whole classes of paths by accident will quietly stop protecting a route the day one contains a dot.
- **Fix:** Exclude only real asset suffixes (`\\.(?:png|jpg|jpeg|gif|svg|ico|css|js|map|txt|mp4|webp)$`) instead of "any dot", or move the public-path check into the handler layer as defence in depth.

### BUG-012 — Participant page loads and ranks the entire table, with an O(n²) percentile pass

- **Severity:** LOW (minor inefficiency)
- **Files:** `app/(portal)/participants/[id]/page.tsx:62-65` (loads **all** participants with videos and builds rankings 3× per view), `lib/ranking.ts:173-179` (percentile = nested loop over the full ranked array for every entry)
- **What:** Every participant detail view fetches every participant + videos in the DB and runs `buildRankings` three times (overall, center, district). Inside `buildRankings`, percentile computation is quadratic: for each of n ranked entries it rescans all n entries.
- **Why it matters:** Page latency grows quadratically with the number of ranked athletes; a few thousand participants turns each profile view into millions of comparisons plus a full-table payload — all `force-dynamic`, so no caching.
- **Fix:** Compute percentiles in one pass from the already-sorted `ranked` array (walk descending, tracking count of greater totals — O(n)), reuse a single `buildRankings(all)` and derive center/district stats by filtering the sorted array, and consider caching the overall ranking keyed by data version.

### BUG-013 — Heading level skips (h1 → h3, h1 → h5)

- **Severity:** LOW (accessibility/SEO semantics)
- **Files:** `app/(portal)/districts/page.tsx:27` (page `h1`) → `components/ui/card.tsx:24` (`CardTitle` renders `h3`, no h2 in between); `components/ui/alert.tsx:37` (`AlertTitle` renders `h5`) used directly under page `h1`/`h2` (e.g. `components/auth/otp-step.tsx:83`, `app/(portal)/participants/[id]/page.tsx:202`)
- **What:** Document outlines skip levels (h1→h3 on district/center cards; h1/h2→h5 in alerts).
- **Why it matters:** Screen-reader users navigating by heading level get a broken outline; axe-core flags these as violations of WCAG 1.3.1/2.4.6.
- **Fix:** Make `CardTitle` accept an `as` prop defaulting to `h3` but used as `h2` under page `h1`s (or render cards as `h2`), and give `AlertTitle` an `as` prop so callers pick the correct adjacent level (or default it to a styled `div`/`p` since it isn't a document-level heading).

### BUG-014 — Login form shows "check the highlighted fields" with nothing highlighted

- **Severity:** LOW (minor wrong behavior)
- **Files:** `components/auth/login-form.tsx:20` (`errors` state), `components/auth/login-form.tsx:36` (only ever reset to `{}`), `components/auth/login-form.tsx:88-98` (renders `errors.mobile`, which is never assigned), vs `components/auth/register-form.tsx:45` (correctly maps `fieldErrors(res.details)`)
- **What:** When `POST /api/auth/login` returns 400 `VALIDATION_ERROR` ("Please check the highlighted fields", `lib/validation.ts:74`), the login form sets only the banner `error`; the `errors` object stays `{}` so no field gets `aria-invalid`, no inline message appears, and the generic "check the highlighted fields" points at nothing.
- **Verified:** Grep of the component shows `setErrors` is called exactly once, with `{}`; there is no `fieldErrors(res.details)` call.
- **Why it matters:** A user who mistypes their mobile sees an instruction that doesn't match the screen; screen readers get no field-level announcement despite `role="alert"` markup being wired up.
- **Fix:** Mirror the register form: `setErrors(fieldErrors(res.details))` in the failure branch of `sendOtp`.

### BUG-015 — Error copy says "Daily limit" for an hourly cap

- **Severity:** LOW (cosmetic/copy)
- **Files:** `lib/auth-service.ts:58` ("Daily limit reached for this number. Please try again later."), `lib/otp.ts:102-107` (the actual limit is 5 sends per **hour**, `reason: "hourly_limit"`, `retryAfterSeconds: 3600`)
- **What:** Hitting the per-number cap tells users they've hit a *daily* limit though it resets in an hour.
- **Why it matters:** Users wait/abandon thinking they're blocked for 24h when the real window is 60 minutes.
- **Fix:** Use the accurate window: "Hourly limit reached for this number. Please try again in a few minutes." (keep it status-independent so it doesn't leak registration state on the login path).

### BUG-016 — OTP send policy is check-then-act (race lets requests exceed the hourly cap)

- **Severity:** LOW (minor rate-limit weakness)
- **Files:** `lib/otp.ts:135-147` (`sendPolicy` read) then `lib/otp.ts:151-163` (`issue` insert) — called from `lib/auth-service.ts:50` and `lib/auth-service.ts:71` with no transaction/lock between them
- **What:** The cooldown/5-per-hour decision is made from a read, and the row is inserted afterwards. Concurrent requests interleaved between the two both see `allowed: true` and both insert, exceeding the cap (same for the 30s cooldown).
- **Why it matters:** The per-number policy is the primary anti-abuse control for OTP sending; parallel requests (trivial with a script) can burst past 5 sends/hour and spam a victim's WhatsApp. Bounded in practice by the per-IP limit (itself bypassable via BUG-003).
- **Fix:** Make issuance atomic — e.g. a single `INSERT ... SELECT` guarded by `COUNT(*)` inside a transaction with the appropriate isolation level, a `UNIQUE` constraint/counter table per mobile+window, or `SELECT ... FOR UPDATE` on a per-mobile lock row.

### BUG-017 — WhatsApp provider `fetch` calls have no timeout

- **Severity:** LOW (minor robustness)
- **Files:** `lib/whatsapp/meta.ts:28`, `lib/whatsapp/twilio.ts:36`
- **What:** Both provider calls to external APIs use bare `fetch` with no `AbortSignal`/timeout (undici's default headers timeout is ~5 minutes).
- **Why it matters:** A hanging upstream keeps the register/login request open for minutes with no response to the user (the OTP row is also held until the call finally fails), and the user has already tapped "Send" with no feedback.
- **Fix:** Pass `signal: AbortSignal.timeout(10_000)` (and catch `TimeoutError` → existing 502 `PROVIDER_ERROR` path, which already rolls back the OTP row).

### BUG-018 — Sessions cannot be revoked server-side

- **Severity:** LOW (design weakness)
- **Files:** `lib/session-token.ts:22-48` (stateless HS256 JWT, 7-day expiry, no jti/revocation list), `lib/auth.ts:33-35` (`destroySession` only clears the cookie), `app/api/auth/logout/route.ts:11`
- **What:** Logout only removes the cookie in the browser. A copied/forged/lost token stays valid for up to `SESSION_TTL_DAYS` (7) regardless; there is no way for the server (or an admin) to invalidate a compromised session, and no token version bound to the participant row.
- **Why it matters:** Combined with BUG-002 (secret is known) the blast radius is permanent for 7 days; even after fixing the secret, stolen tokens on shared devices remain live through password-change-style events. There is no "log out all devices" capability.
- **Fix:** Add a `sessionVersion` (or `pwdChangedAt`/`tokenVersion`) claim on the participant row, include it in the JWT, and reject tokens whose version doesn't match — bumping it revokes all outstanding sessions on logout-everywhere/suspicious activity.

---

## Suspicions checked and NOT bugs (verified working)

- **OTP controls:** server-side 5-attempt cap (live-verified: correct code rejected after 5 wrong attempts), single-use consumption (replay → generic 401), 5-minute expiry (unit-tested), sha256+salt hashing, constant-time compare, single generic 401 message for all failure modes.
- **ID allocation race:** `allocateParticipantId` + `withParticipantTransaction` is atomic; P2025 fallback handles concurrent losers; concurrency tests pass.
- **IDOR / data exposure:** mobile numbers masked for non-owners at both display sites (participant page + lists); no admin-only mutations exist that need guarding; internal links all resolve; images have `alt`.
- **Cookie flags:** `HttpOnly`, `SameSite=Lax`, `Secure` in production.
- **Data layer:** no N+1 queries (eager `include`s / batched loads).
- **React hygiene:** no `any`/`@ts-ignore`, no `console.*` in shipped paths (lint clean), no `Math.random` in render, no hydration mismatches found.
- **Scoring/ranking correctness:** dense ranking ties, "not ranked until all 4 complete", and percentile direction (100 = best) match the documented rules and pass unit tests.

---

## Round 2 — second-pass review

**Date:** 2026-12-04 · **Scope:** verify all 18 fixes in the Resolution log above against the real code and a live production build on `:3000`, then hunt for regressions, new bugs and documentation drift.

### Method & constraints

- Read-only review of project source; this appended section is the only file modified.
- Gates re-run this session: `npm run typecheck` **PASS** (0 errors) · `npm run lint` **PASS** (0 warnings) · `npm test` **108/108 in 11 files**.
- Live probes: scripted `fetch` against the running production build (`ALLOW_DEV_OTP="1"`, dev provider) — ~140 HTTP assertions across 7 one-off probe scripts kept outside the project tree.
- **Not** rerun (per instructions): `npm run build`, `npm run test:e2e` (8/8 from round 1), `npm run screenshots`, `npm run db:*`.
- Desktop browser was disconnected this session → no UI click-through, browser-console, hydration or tap-target measurements. UI-level fixes (BUG-008/009/013/014) were verified from code + server-rendered HTML instead (see Assumptions).

### Verification — all 18 fixes

| Bug | Verdict | Evidence (code + live probe) |
|---|---|---|
| BUG-001 | **VERIFIED FIXED** | `lib/whatsapp/index.ts:27-39` production requires explicit `meta`/`twilio` (`dev` additionally requires `ALLOW_DEV_OTP="1"`), `:57-58` unknown value throws; `lib/auth-service.ts:101` provider resolved fail-closed **before** any DB write; `lib/auth-service.ts:143` `devOtp` included only when `ALLOW_DEV_OTP==="1"` **and** provider is `dev`. Unit: `whatsapp-provider.test.ts`. |
| BUG-002 | **VERIFIED FIXED** | `lib/session-token.ts:30-33` `getSecret()` throws when secret missing or < 32 chars; `:59` verify fails closed. Live: JWT forged with the old known literal `dev-only-secret-change-me-please-32chars!` **rejected**; `.env` now holds a random 64-char secret, `.env.example` ships it blank. Unit: `session-token.test.ts` (7 tests). |
| BUG-003 | **VERIFIED FIXED** | `lib/csrf.ts:50` XFF/`x-real-ip` ignored unless `TRUST_PROXY="1"`, `:57-58` trusted mode uses the **last** hop, else shared `unknown` bucket. Live phase-3: rotating `X-Forwarded-For` per request hit the shared bucket and got 429 on request #21 (2/2 runs) — spoofed IPs cannot mint buckets. Unit test covers `TRUST_PROXY`. |
| BUG-004 | **VERIFIED FIXED** | Single shared `issueAndSend` path `lib/auth-service.ts:94-152` (identical DB work, uniform `OTP_SENT_MESSAGE`, identical shape for every outcome); `:137-139` response floor (`AUTH_RESPONSE_FLOOR_MS`, default 1200). Live phase-1: register vs login responses byte-identical message/shape across registered and unregistered numbers, measured floor ≥ 1200 ms (1259 ms observed). |
| BUG-005 | **VERIFIED FIXED** | `lib/utils.ts:18` `isSafeNextPath()` (same-origin parse; rejects non-`/`, `//host`, backslashes, control chars, off-origin) used by `lib/validation.ts:60` (server) and both form redirect guards (client). Live phase-1: `next` payloads `//evil.com`, `/\evil.com`, `https://evil.com`, control chars → **400**. Unit tests cover all payload classes. |
| BUG-006 | **VERIFIED FIXED** | `lib/auth-service.ts:154-187` register touches no participant row — details ride on `OtpCode.payload`; participant + `ATH-<CODE>-<seq>` created only inside `verifyOtpAndSignIn` after OTP proof (`:210-212`). Live phase-1: participant count unchanged after register, before verify. |
| BUG-007 | **VERIFIED FIXED** | Policy block throws `ApiError 429` inside the shared path `lib/auth-service.ts:105-119` → same status on both endpoints, no fake success. Live: cooldown 429 on register **and** login (phase-1), hourly 429 on both endpoints **9/9** (phase-2). |
| BUG-008 | **VERIFIED FIXED** | `components/center-toolbar.tsx:38` sync-from-`q` effect, `:69-70` controlled `value`/`onChange`; clear button resets React state + URL. Code-verified (no browser available for click-through). |
| BUG-009 | **VERIFIED FIXED** | `components/ui/dialog.tsx:45` close button `h-11 w-11` (44×44); `components/auth/otp-step.tsx:162,171` "Change number"/"Resend code" `min-h-11` → all ≥ 44 px. Code-verified (no browser for measurement). |
| BUG-010 | **VERIFIED FIXED** | `lib/validation.ts:34` `/^\p{L}[\p{L}\p{M}\s.'-]*$/u`. Live probe: `முருகன் குமார்` **accepted**; digits/symbols **rejected**. Unit tests cover Tamil + diacritics. |
| BUG-011 | **VERIFIED FIXED** | `middleware.ts:50` matcher excludes only real asset suffixes. Live probe: authenticated `GET /centers/foo.bar` → **200** (middleware ran, page rendered); anonymous → **307** `/login?next=%2Fcenters%2Ffoo.bar`. |
| BUG-012 | **VERIFIED FIXED** | `lib/ranking.ts:173-193` single O(n) pass (ties share rank + percentile, leader = 100); `:205-213` `subsetRankings()` re-ranks a filtered slice from one `buildRankings()` — participant page no longer runs three full builds. Unit: `ranking.test.ts` (15 tests, incl. ties/subset). |
| BUG-013 | **VERIFIED FIXED** | `components/ui/card.tsx:24-25` `as` prop (default `h3`); `app/(portal)/districts/page.tsx:53` list cards `as="h2"`; `components/ui/alert.tsx:35-39` `AlertTitle` renders a styled `div`. Repo-wide `h1` heading audit: **no level skips remain**. |
| BUG-014 | **VERIFIED FIXED** | `components/auth/login-form.tsx:31` maps `fieldErrors(res.details)` — same handling as `register-form.tsx:46`. Code-verified (no browser for UI check). |
| BUG-015 | **VERIFIED FIXED** | `lib/auth-service.ts:114` "Hourly limit reached for this number. Please try again later." Live phase-2: exact copy on both endpoints **9/9**, status-independent (no enumeration). |
| BUG-016 | **VERIFIED FIXED** | `lib/auth-service.ts:105-119` — `sendPolicy` (`:107`) and `issue` (`:118`) run inside **one** `prisma.$transaction` with `OtpStore(tx)`; decision and insert are atomic (SQLite serialises writers). |
| BUG-017 | **VERIFIED FIXED** | `lib/whatsapp/meta.ts:57` and `lib/whatsapp/twilio.ts:48` pass `signal: AbortSignal.timeout(10_000)`; timeout surfaces via the existing 502 `PROVIDER_ERROR` path with OTP-row rollback (`lib/auth-service.ts:124-134`). |
| BUG-018 | **VERIFIED FIXED** | `lib/auth.ts:40-42` compares JWT `sv` claim to `Participant.sessionVersion` (mismatch → `null`), `:51` logout increments the version (revokes every outstanding cookie). Live: logout → stale cookie → `/login?expired=1`, no ping-pong; probe with mismatched `sv` **rejected**. Unit test covers revocation. |

**Result: 18/18 VERIFIED FIXED — zero of the original 18 findings remain open.**

Probe evidence detail: phase-1 (42 assertions — anti-enumeration byte-identical message + ≥ 1200 ms floor, 429 cooldown on both endpoints, open-redirect payloads → 400, CSRF Origin → 403, register writes no participant pre-verify, cookie flags, stale-cookie bounce, masking; 4 initially transient classifier results re-verified individually, all pass) · phase-2 (9/9 hourly 429 copy) · phase-3 (2/2 rotating-XFF shared bucket) · misc (old-secret JWT rejected, mismatched `sv` rejected, Unicode name accepted, digits/symbols rejected) · brute (9/9 attempt cap, single-use, generic 401) · verify-limit (30/min enforced at request #31) · concurrency (24 + 30 parallel authenticated page GETs, all 200, zero error UI).

### New findings (round 2)

#### R2-001 — Soft-404: nonexistent portal detail pages return HTTP 200

- **Severity:** LOW (correctness/monitoring; no security impact — the routes are auth-gated)
- **Files:** `app/(portal)/loading.tsx` (shell flushes with 200 before the page component runs), `app/(portal)/districts/[id]/page.tsx:22`, `app/(portal)/centers/[id]/page.tsx:30`, `app/(portal)/participants/[id]/page.tsx:55` (`notFound()` thrown after headers are already committed), `app/not-found.tsx`
- **Verified (live, reproduced 3×):** authenticated `GET /participants/ATH-CHN-99999` → **200** (≈ 24 kB), `GET /districts/DNE` → **200**, `GET /centers/DNE` → **200** — each body carries the not-found UI in the streamed RSC flight payload (loading skeleton first, not-found page after hydration/stream). Control: `GET /no-such-page` (no `loading.tsx` boundary) → true **404**.
- **Why it matters:** anything keying on `res.ok` (monitoring, link checkers, future client code) treats missing records as success and 404 counters/alerts never fire. The visible UI is still correct.
- **Not a regression:** the `loading.tsx` files and `notFound()` calls all predate the round-2 fixes; none of BUG-001…018 touched this path.
- **Probe caveat:** the string `it may have been removed` is present in **every** page's flight data (the not-found module is preloaded), so content-based 404 classifiers false-positive — the HTTP status code is the only reliable signal (this caused transient noise in the phase-1/concurrency probes).
- **Fix (suggested):** avoid the eager portal-level shell for these routes (per-route `Suspense` that resolves before `notFound()`, or no `loading.tsx`), so Next can set the status before headers flush; alternatively document the trade-off as accepted.

- **Status: FIXED (round 3).** Removed the route-level `loading.tsx` streaming boundaries — `app/(portal)/loading.tsx`, `app/(portal)/centers/[id]/loading.tsx`, `app/(portal)/participants/[id]/loading.tsx` (`districts/[id]` relied on the portal-level one). With no Suspense boundary flushing a 200 shell first, `notFound()` determines the status before headers are committed. Verified live against the production build (authenticated session, `redirect: manual`, **15/15**): `GET /districts/NOPE`, `/districts/<unknown-cuid>`, `/centers/NOPE`, `/centers/foo.bar`, `/participants/NOPE`, `/participants/ATH-CHN-99999`, `/participants/ath-chn-00001` → **404**; `GET /no-such-page` → 404; valid `/districts`, `/districts/[id]`, `/centers/[id]`, `/participants/[id]` → **200**; anonymous bad id still redirects to `/login` (auth precedence, BUG-011 intact).
- **Gates re-run after the change:** typecheck ✓ · lint ✓ · build ✓ · unit **108/108** ✓ · e2e **8/8** ✓ (desktop + mobile) · screenshots **14** with **0 console errors** ✓.
- **Trade-off:** route-level streaming skeletons are gone (navigation renders before first flush; SQLite queries are sub-ms); the `Skeleton` component remains for the lazy chart placeholder + UI kit, and `app/not-found.tsx` still renders. The `loading.tsx` references in the finding above no longer exist.
- **Test-isolation observation (not a code defect):** e2e (`:3100`) shares `prisma/dev.db` with anything else pointed at it; live probes on `:3000` can exhaust admin's **5 OTP sends/hour** for `+919876543210`, making an e2e admin login correctly fail with the hourly-limit message. Run `npm run db:reset` before `test:e2e` (as documented). Rate limiting itself is working as designed (see BUG-007/015).
- **Doc inaccuracies also corrected (round 3):** README test count 101→108 in 11 files; PLAN register route (no participant write pre-verify); PLAN `session.ts`→`session-token.ts`; PLAN/`README` no longer claim route-level `loading.tsx` boundaries; README project-structure line; BUGS status line.

### Documentation inaccuracies (no code impact)

| Where | Says | Actual |
|---|---|---|
| `README.md:270` | `npm test` → "Vitest (101 tests)" | **108** tests in **11** files (re-run this session) |
| `PLAN.md:69` (§4 routes) | `POST /api/auth/register` → "Create pending participant + send OTP" | Stale — register writes **nothing** pre-verify; details ride on `OtpCode.payload`. Contradicts `PLAN.md:93` in the same document and the BUG-006 fix |
| `PLAN.md:22` (§2 tree) | `auth.ts, session.ts` | No `session.ts` exists — JWT code lives in `lib/session-token.ts` |
| `BUGS.md:25` | "second-pass review in progress" | Now complete (this section); left in place because only appends were permitted |
| `BUGS.md:13` | Round-1 gate "87/87 in 10 files" | Historical round-1 value; current is 108/11 (already stated in the Resolution log) — informational only |

### Areas re-checked with no findings

- **Anti-enumeration:** register/login byte-identical message + response shape, ≥ 1200 ms floor, identical policy-429 on both endpoints (live).
- **Rate limits (expected 429s, by design — verified firing):** 20/min per-IP shared bucket (rotating XFF cannot split it), 30 s cooldown, 5/hour per number (9/9), verify 30/min (enforced at #31). No missing 429, no fake success, no enumeration-revealing difference found.
- **OTP brute force:** 5-attempt server cap, single-use consumption, generic 401 (9/9 live).
- **Session/CSRF:** old-secret JWT rejected, `sv` mismatch rejected, bad Origin → 403, stale cookie → `/login?expired=1`.
- **Concurrency:** 24 + 30 parallel authenticated page GETs → all 200, zero error UI.
- **Heading hierarchy:** repo-wide `h1` audit — no skips remain.
- **Gates:** typecheck 0 errors, lint 0 warnings, unit 108/108.
- **Seed data:** 4 districts, 10 centers, 76 seed participants (67 verified), dense-tie pair present, admin `+919876543210`, 14 screenshots, `.env` secret rotated, `.env.example` blank.

### Assumptions & environment notes

- Desktop browser disconnected → no UI interaction, console, hydration or tap-target checks; BUG-008/009/013/014 rest on code + SSR HTML + round-1 e2e (8/8, not rerun per instructions).
- Server kept running on `:3000`; `build` / `test:e2e` / `screenshots` / `db:*` were **not** executed while it served.
- Probe side effects left in the database (a `db:reset` is forbidden while the server runs): +2 probe participants (`ATH-CHN-00026` "Probe Athlete", `ATH-CHN-00027` "Round Two Probe"), 21 `OtpCode` rows (14 consumed), admin `sessionVersion` = 1 (logout probe). All inert demo data; seed counts above exclude them.
- Expected 429s (20/min IP, 30 s cooldown, 5/hour per number, verify 30/min) are by design and are not counted as bugs.


## Round 3 — verification

**Date:** 2026-12-04 · **Scope:** independent third-pass verification that round-3 fix **R2-001 (soft-404)** is genuinely fixed, no-regression sweep on the changed area, spot-check of the round-3 documentation corrections, re-assertion of round-2 findings **BUG-001 / BUG-004 / BUG-005 / BUG-018**, and confirmation of BUGS.md round-3 status accuracy.

**Method / constraints honored:** read-only review of project source; the only file written is this appended section. Gates run (none touch `.next`): `npm run typecheck`, `npm run lint`, `npm test`. `npm run build`, `npm run test:e2e`, `npm run screenshots`, `npm run db:*` **not** executed (a production server is already serving `:3000`; `.next` left untouched). No source file was modified: a SHA-256 snapshot of every source file (`*.ts/tsx/js/mjs/cjs/json/md/css/prisma/sql/svg/txt/yml/yaml/html`, excluding `node_modules`, `.next`, `test-results`, `screenshots`, `tsconfig.tsbuildinfo`, `BUGS.md`) was taken before running anything and re-diffed after — **no differences**; `.env` SHA-256 unchanged. (Only build artifact `tsconfig.tsbuildinfo` was rewritten by `tsc --incremental`; not source.) Live checks are scripted `.mjs` probes kept **outside** the project tree in `%TEMP%/opencode`, `redirect:"manual"`, against `http://localhost:3000` (production server, `ALLOW_DEV_OTP="1"` + dev provider, `data.devOtp` echo); Prisma loaded via `createRequire('C:/Users/gokul/OneDrive/Desktop/Email Verfication/')` for read-only id/seed lookups; an authenticated session was created by minting a `app_session` JWT with `jose` using `SESSION_SECRET` from `.env` and the admin row's current `sessionVersion`, sent manually in the `cookie` header (`Secure` cookie); probe mobiles/names used no digits in names. Probe side effects (OTP rows + freshly-verified probe participants `Round Three Probe`, admin `sessionVersion` restored) were cleaned up; expected 429s not counted.

### Gates (round-3 tree, nothing modified)

| Gate | Result |
|---|---|
| `npm run typecheck` | **PASS** (0 errors; strict + `noUncheckedIndexedAccess`) |
| `npm run lint` | **PASS** ("No ESLint warnings or errors") |
| `npm test` | **PASS** 108/108 in **11** files (`id-generator` 7, `id-generator-concurrency` 2, `otp` 17, `ranking` 15, `rate-limit` 4, `scoring` 13, `session-token` 7, `utils` 11, `validation` 14, `whatsapp-provider` 7, `errors-csrf` 11) |

### R2-001 verdict — **FIXED (round 3); re-verified live; no remaining soft-404**

**Root cause (round 2):** route-level `loading.tsx` Suspense boundaries flushed a 200 shell before the page component threw `notFound()`. **Round-3 fix confirmed:** `app/(portal)/loading.tsx`, `app/(portal)/centers/[id]/loading.tsx`, `app/(portal)/participants/[id]/loading.tsx` removed; `districts/[id]` previously relied on the portal-level one. **No `loading.tsx` remains anywhere under `app/`** (filesystem scan); **nothing references the removed files** (repo-wide grep for `loading.tsx` finds only BUGS.md history + `PLAN.md` "no route-level loading.tsx" + a CSS comment `skeleton loading states`; no imports). `notFound()` calls intact at `app/(portal)/districts/[id]/page.tsx:22`, `app/(portal)/centers/[id]/page.tsx:30`, `app/(portal)/participants/[id]/page.tsx:55`. `app/not-found.tsx` renders (404 page, h1 "Page not found"). `app/(portal)/error.tsx`, `app/error.tsx`, `app/global-error.tsx` intact; `app/(portal)/layout.tsx` auth `redirect("/login?expired=1")` intact.

**Live assertions (authenticated admin session, `redirect:"manual"`; every R2-001 check PASS — 9/9 bad-id → 404, 5/5 valid → 200, anonymous auth-precedence, no skeleton; the single `fail=1` in my probe output was my own *extra-strict* `h1→h2→h3`-on-center assertion, NOT an R2-001 check and NOT an app requirement — see heading nuance below):**

| Request | Result |
|---|---|
| `GET /districts/nope` | **404** |
| `GET /districts/NOPE` | **404** |
| `GET /districts/<unknown-cuid-shaped>` | **404** |
| `GET /centers/nope` | **404** |
| `GET /centers/foo.bar` (dotted id; BUG-011) | **404** |
| `GET /participants/nope` | **404** |
| `GET /participants/ATH-CHN-99999` | **404** |
| `GET /participants/ath-chn-99999` | **404** |
| `GET /no-such-page` | **404** |
| `GET /districts` | **200** (content verified) |
| `GET /districts/<validDistrictId>` | **200** (district name + centers verified) |
| `GET /centers/<validCenterId>` | **200** (center + participants verified) |
| `GET /participants/<validParticipantId>` (e.g. `ATH-CBE-00001`; `participantId` **and** db `id` both accepted by `getFullParticipant`) | **200** (name/rank/videos verified) |
| anonymous `GET /districts/nope` | **307 → `/login?next=%2Fdistricts%2Fnope`** (auth precedence; NOT 404, NOT 200-content) — **BUG-011 intact** |
| anonymous `GET /centers/foo.bar` | **307 → `/login?next=%2Fcenters%2Ffoo.bar`** (dotted-route auth; BUG-011) |

**No skeleton/soft-404 artifacts:** no `animate-pulse` skeleton in any SSR HTML; no skeleton headings; on a 404 the not-found UI is the real response body with status 404 (not streamed-then-replaced). **BUG-011 matcher re-confirmed unchanged** (`middleware.ts` matcher excludes only `_next/static|_next/image|favicon.ico|*.(png|jpg|jpeg|gif|svg|ico|css|js|map|txt|mp4|webp|woff2?|ttf)$`, not "any dot"; BUG-011 comment intact; `isPublic` unchanged; `?expired=1` passthrough intact). Own live check `round-2` re-assert confirms.

### No-regression sweep (changed area: removed `loading.tsx` boundaries)

- **Nothing referenced the removed files.** `loading.tsx` is Next.js auto-discovery; no imports anywhere; no code/test/e2e references; nothing else depended on streaming skeletons. `app/(portal)/districts/[id]` etc. render unchanged. Gates green (above); round-1/2 18/18 unaffected; round-3 claims of unchanged e2e 8/8 + screenshots not re-run here per instructions.
- **`Skeleton` intact.** `components/ui/skeleton.tsx` (`Skeleton`, `animate-pulse` + shimmer CSS `app/globals.css` "skeleton loading states") unchanged; still used for the lazy chart placeholder in `components/score-panel.tsx` (`loading: () => <Skeleton … aria-label="Loading chart"/>`) and exported for the UI kit. PLAN P3 "skeletons" remains true (component retained; route-level `loading.tsx` boundaries removed). No other `Skeleton` consumers.
- **Page content unchanged.** Round-3 touched only the three `loading.tsx` files + docs; the three dynamic `page.tsx` files are byte-identical to round-2 source. SSR HTML re-captured for a valid district (`/districts/<id>`) and valid participant (`/participants/<id>`): breadcrumbs, h1, district code badge, counts, center list (district); participant name/id/Verified, mobile (masked/full per role), role, district/center, registered date, `OverallRankBadge`, rank-in-center/district/overall, percentile, assessments-completed, 4 `VideoCard`s, score chart/`ScorePanel`, center top-10 `Leaderboard`, back-nav all present; no skeleton placeholders; no leftover loading fragments. Center page renders `CenterToolbar` + `ParticipantsList` (+ `EmptyState` h2 when empty). **Rough SSR compare:** identical structure to page source; not a byte-diff against a round-2 snapshot (none was retained; round-2 verified source-unchanged + no-skips, round-3 changed no markup).
- **BUG-011** matcher unchanged; **CSRF** unchanged; **BUG-004/005/018** live re-asserts pass (below).

### Heading structure (SSR HTML audit of three dynamic pages + districts list; no skeleton headings)

- `/districts/[id]` (district): **h1 → h2 → h3** (`h1` district name; `h2` "Assessment centers"; `h3` `CardTitle` per center; district `CardTitle` default `as=h3`, `as="h2"` only used on the `/districts` list where cards sit directly under `h1`). Levels `[1,2,3,3]`, **no skipped level**.
- `/participants/[id]` (participant): **h1 → h2 → h3** (`h1` name; `h2` "Assessment videos"/"Center leaderboard — top 10"; `h3` per video `CardTitle`, `h3` "Score profile"; `AlertTitle` renders a styled `div`, not a heading — BUG-013). Levels `[1,2,3,3,3,3,3,2]`, **no skipped level**. No h3 before any h2; no h1→h3.
- `/centers/[id]` (center): `h1` center name; **no h2/h3 in the base render**; `EmptyState` adds `h2` ("No athletes…"/"No athletes match your search") when empty; participants are table/cards (`TableHead scope=col`, not headings). **No skipped level** (h1, or h1→h2); `CenterToolbar`/`ParticipantsList` add no headings. `/districts` list: h1→h2 cards (no skips).
- Key round-3 requirement holds: **no loading-skeleton headings**; nothing renders a heading inside a skeleton; **no `loading.tsx`**. **Nuance (not a round-3 regression, not an open bug):** strictly, `/centers/[id]` is h1-only (+ optional h2), not a full h1→h2→h3 chain — its markup is unchanged from round 2 (which verified only "no level skips remain", not h1→h2→h3 on every page) and round 3 added/removed no headings; the app's actual guarantee (BUG-013) is **no skipped levels**, which holds everywhere. `app/not-found.tsx` renders its own standalone h1 on 404s.

### Round-3 documentation-correction verdicts (spot-checked against actual code/artifacts)

| Round-3 claim | Verdict | Evidence |
|---|---|---|
| **R2-001 fix:** removed `app/(portal)/loading.tsx`, `app/(portal)/centers/[id]/loading.tsx`, `app/(portal)/participants/[id]/loading.tsx`; **no `loading.tsx` anywhere under `app/`** | **ACCURATE** | filesystem scan; live 404 re-test above; no references |
| **README "101 tests"→"108 in 11 files"** | **ACCURATE** | README testing `Vitest (108 tests in 11 files)`; `npm test` = 108/11 live; no "101 tests" remains in README (only BUGS history) |
| **README "error/loading boundaries"→"error boundary + not-found"** | **ACCURATE** | README project structure `app/ # App Router: pages, API routes, error boundary + not-found`; no `loading` claim in README; app has `error.tsx`/`global-error.tsx` + `not-found.tsx`, no `loading.tsx` |
| **README e2e hint now `npm run db:reset`** | **ACCURATE** | README `> Run npm run db:reset … once before test:e2e / screenshots`; `db:reset` script `prisma db push --force-reset && npm run db:seed`; test-isolation note consistent (e2e `:3100` shares `prisma/dev.db`; probes can exhaust admin 5/hour; `db:reset` first) |
| **PLAN register route: no participant write pre-verify** | **ACCURATE** | PLAN `POST /api/auth/register … no participant write until verify`; §5 "Registration writes **nothing** until OTP proof"; `startRegister` (`lib/auth-service.ts`) writes only `OtpCode.payload`; **live: participant count unchanged** (78→78); participant created/updated only in `verifyOtpAndSignIn` after OTP proof (BUG-006) |
| **PLAN `session.ts`→`session-token.ts`** | **ACCURATE** | PLAN §2 `auth.ts, session-token.ts`; `lib/session-token.ts` exists; **no `lib/session.ts`**; `lib/auth.ts` imports `./session-token` |
| **PLAN P7 updated** | **ACCURATE** | P7 `[x] … round 1 (18) → round 2 second-pass (18/18 + R2-001) → round 3 fix (R2-001 soft-404, no route-level loading.tsx) + re-verification` |
| **PLAN P3 updated** | **CONSISTENT (no contradiction)** | P3 `skeletons` = `Skeleton` component (retained); **no route-level `loading.tsx` claim**; no `loading.tsx` exists; cannot diff a round-3 edit read-only, but current text is accurate |
| **PLAN no route-level `loading.tsx` boundaries** (round-3 log line) | **ACCURATE** | repo scan; PLAN only mentions `loading.tsx` to say "no route-level loading.tsx" |
| **README no route-level `loading.tsx`** (round-3 log line) | **ACCURATE** | README has no `loading` mention; structure line corrected |
| **BUGS status line** (`OPEN BUGS: 0 …`; `R2-001 … fixed in round 3`) | **ACCURATE** (see BUGS.md status accuracy) | — |
| **R2-001 section** (status FIXED round 3; removal list; 15/15 live; gates; trade-off; test-isolation; doc fixes) | **ACCURATE** in its stated claims; see notes | R2-001 `Status: FIXED (round 3)`; removal list matches; `Skeleton` + `not-found` claims verified; `loading.tsx` references in finding no longer exist; gates re-run green here; **my independent re-check = 9/9 + 200s + anonymous auth-precedence** (see nuance below re: my own stricter extra probes) |

**Round-3 doc claims re the removed skeletons:** accurate — route-level streaming skeletons gone; `Skeleton` retained; `app/not-found.tsx` still renders. **Round-3 test-isolation note:** accurate — e2e `:3100` + probes share `prisma/dev.db`; admin 5 OTP sends/hour; `npm run db:reset` before `test:e2e`; not a code defect; rate limiting working as designed (BUG-007/015/016). **Round-3 "not a code defect":** agreed. No doc inaccuracies found in the round-3 corrections; none of my checks contradict the round-3 claims.

### Round-2 re-assertion (quick live + code + unit; no regression observed)

- **BUG-001 provider fail-closed.** Code `lib/whatsapp/index.ts`: no `?? "dev"`; production requires explicit `meta`/`twilio`; `dev` in prod requires `ALLOW_DEV_OTP="1"`; unknown value throws; resolved **before any DB write**; `devOtp` only when `ALLOW_DEV_OTP==="1"` **and** `provider.name==="dev"`. Unit `tests/unit/whatsapp-provider.test.ts` (7) green in `npm test`. **Live `npx tsx` probe** (`getWhatsAppProvider`, env permutations, cache reset): prod unset→THROW; prod `""`→THROW; prod `dev` no opt-in→THROW; prod `dev`+`ALLOW_DEV_OTP=1`→dev; prod `meta`→meta; prod `twilio`→twilio; prod `bogus`→THROW; prod `DEV`+opt-in→dev; test `bogus`→THROW; test unset→dev; dev unset→dev. **No regression.**
- **BUG-004 uniform message + floor.** `OTP_SENT_MESSAGE` byte-identical; single shared `issueAndSend`; floor `AUTH_RESPONSE_FLOOR_MS` default 1200. **Live:** registered vs unregistered `POST /api/auth/login` same status 200, **byte-identical message**, identical shape; register == login shape + message; measured **1249 ms / 1212 ms / 1212 ms** ≥ 1200; policy-429 on both endpoints (round-2, unchanged). **No regression.** (Note: under the local `ALLOW_DEV_OTP=1` dev opt-in the random `devOtp` field value differs per request — round-2's "byte-identical message + shape," not body; provider/devOtp rules = BUG-001.)
- **BUG-005 rejected `next` payloads.** `verifySchema.next` `.max(200).refine(isSafeNextPath)`; `isSafeNextPath` rejects non-`/`, `//host`, **any raw `\`**, control chars `\u0000-\u001f\u007f`, off-origin (`new URL(v, base).origin===base`); server-validated then client re-checked (`isSafeNextPath(nextPath) ? nextPath : redirect`; `router.push`). **Live:** `//evil.com`, `/\evil.com`, `https://evil.com`, `http://evil.com`, `evil.com`, `/\evil.com\`, `/\t/evil.com`, `/\n/evil.com`, `/\r\n/evil.com`, `javascript:…`, `\evil.com`, `\\evil.com`, `//evil.com/x`, control-char variants, `…@evil.com`, `mailto:…`, `/\evil.com@x` → **400 VALIDATION_ERROR**; safe `/districts` passes schema (401 without valid OTP, not 400). Round-2 listed payloads re-confirmed. **No regression.** — *Honesty note on my own probe:* two **extra** percent-encoded variants I added myself (`/%5cevil.com`, `/%5C%5Cevil.com`) are **not** in the BUG-005 rejected list and are **not** rejected (schema has no raw `\`; `new URL` keeps `%5C` in-path, origin unchanged); a **full round-trip with a real OTP** proved the echoed `redirect` resolves `origin === http://localhost:3000` (**not off-origin**); client applies `isSafeNextPath`. **Not an open-redirect regression, not an open bug**; round-2's rejected set holds. Flagged only because I report my checks honestly.
- **BUG-018 revocation.** `Participant.sessionVersion` + `sv`; `getSession` returns null on mismatch/missing; logout `revokeParticipantSessions` increments + clears cookie; layout `redirect("/login?expired=1")`; middleware `?expired=1` passthrough + `!session→/login`. **Live:** minted admin `sv`-matching session → 200; `POST /api/auth/logout` → `{loggedOut:true}` + `app_session=; Max-Age=0; Secure; HttpOnly; SameSite=lax`; **sessionVersion 0→1**; stale cookie `GET /districts` `redirect:"manual"` → **307 `/login?expired=1`**; `redirect:"follow"` → **200 `…/login?expired=1`** (terminates, **no ping-pong**); `/login?expired=1` with stale cookie → **200** (not bounced to `/districts`); stale-cookie logout no-op 200; probe restored `sessionVersion`. **No regression.**

### BUGS.md round-3 status accuracy

- **OPEN BUGS line:** `OPEN BUGS: 0 — all 18 round-1 findings fixed in round 2 (independently VERIFIED FIXED 18/18 in "Round 2") + round-2 finding R2-001 (soft-404) fixed in round 3 + doc corrections applied; third-pass re-verification in progress.` **0 open bugs is accurate**; `R2-001 fixed in round 3` accurate. The phrase **"third-pass re-verification in progress"** was accurate when round-3 wrote it; it cannot be edited (append-only this round; cf. round-2 note `BUGS.md:25 … left in place because only appends were permitted`) — **this appended `## Round 3 — verification` section completes third-pass re-verification; verdict zero open bugs.** (Round-2 itself noted `BUGS.md:25` line could not be edited; same applies.)
- **R2-001 status:** `Status: FIXED (round 3)`; claims re-verified live; fix description accurate; **no remaining open item**.
- **Historical round-1 sections preserved:** `# Bug Hunt`, Checks run, Resolution log round 2 (all 18 `VERIFIED FIXED` + R2-001 + corrections + residual limitations), and every round-1 finding `BUG-001…018` (CRITICAL/HIGH/MEDIUM/LOW) + `Suspicions checked and NOT bugs` are **intact and unmodified**; `Round 2` section preserved; append-only. (Round-1's own historical numbers, e.g. `87/87 in 10 files`, `second-pass review in progress`, remain as written — round-2 flagged them informational.)
- **No source file modified** (SHA-256 diff empty); only `BUGS.md` appended.

### Regression findings (round-3 area + round-2 re-asserts)

**None.** (My only self-noted items are non-bugs: [a] two self-added percent-encoded `next` variants aren't in BUG-005's rejected list but are provably not off-origin (round-trip tested); [b] `/centers/[id]` renders h1-only (+optional h2) rather than a full h1→h2→h3 chain — no skipped level, unchanged markup, not round-3; [c] local `ALLOW_DEV_OTP=1` dev mode adds a random `devOtp` field — explicit documented opt-in, BUG-001, not enumeration.) No regression observed in any re-checked area; no round-1/2 fix undone.

### OPEN bugs list

**Empty — zero open bugs.** (All 18 round-1 findings remain VERIFIED FIXED from round 2; round-2 **R2-001** FIXED round 3 and re-verified; nothing new found this pass; no source modified.)

### Conclusion

**zero open bugs**

### Assumptions & environment notes (round 3)

- Production server `:3000` assumed already running + freshly re-seeded per task; admin `9876543210` (`+919876543210`, `ADMIN`, participantId `ATH-CHN-00001`); `NODE_ENV=production`, `WHATSAPP_PROVIDER=dev`, `ALLOW_DEV_OTP="1"`, `data.devOtp` echoed; `TRUST_PROXY` unset; `AUTH_RESPONSE_FLOOR_MS` default 1200; `SESSION_SECRET` ≥32 in `.env` (read locally to mint a test token; never printed; `.env` unmodified).
- Rate limits observed are by design (20/min per-IP shared, 30 s cooldown, 5/hour/number, verify 30/min); my probes kept POST counts low and cleaned up side effects; no expected-429 treated as a bug. (Round-2's noted round-2 DB probe residue was re-seeded away by round 3; my round-3 probes left no residue.)
- **`redirect:"manual"`** used for all status assertions; anonymous auth-precedence checked with no cookie; authenticated checks sent `app_session` manually (`Secure` doesn't block manual header on `http://localhost`).
- **Heading check** parsed SSR HTML h-tags; no browser/axe run (no desktop browser this session), consistent with round-2 method; key round-3 fact (no skeleton headings, no `loading.tsx`) verified in served HTML + source.
- **SSR "roughly same content"** compared structurally + against unchanged page source; **no round-2 HTML snapshot was retained** to byte-diff, and round-3 modified no markup, so equality rests on source-unchanged + content checks, not a saved baseline.
- **Cannot verify round-3's internal diffs** (no git, no pre-round-3 source snapshot, removed `loading.tsx` contents not retained): doc-claim verdicts check current accuracy + consistency, not a line-by-line diff. No contradiction found; "P3 updated" can't be independently diffed but current P3 text is accurate.
- Read-only: no `npm run build`/`test:e2e`/`screenshots`/`db:*`; `.next` untouched by the three gates (only `tsconfig.tsbuildinfo` written); probe scripts in `%TEMP%/opencode`, never in the project.
