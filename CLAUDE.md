@AGENTS.md

## Big Projects (bulk contracts)
- Shipped dark: set `FEATURE_BULK_PROJECTS=true` in Vercel to show the /projects pages, admin menu, APIs and app cards.
- Servigic is the contracting party; pros do labour only. There is no commission: the admin sets a **contract amount** after the free site visit. 15-day fix guarantee (`warrantyDays`).
- Code: `src/lib/bigProjects*.ts`, `src/app/projects`, `src/app/e/[token]` (private estimate link), `src/app/admin/projects`, `src/app/api/{projects,mobile/projects,mobile/provider/projects,admin/projects}`.
- Env: `PROJECTS_ADMIN_EMAILS`, `PROJECTS_SLA_FIRST_CONTACT_MIN` (default 120), `PROJECTS_INVITE_RESPONSE_HOURS`, optional `TURNSTILE_SECRET_KEY` + `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (captcha is skipped when blank).
- The job-health cron runs the 2-hour first-contact reminder and the pro-invitation reminder/expiry sweep.

## Visit charges
- Pro names a visit charge in each bid (`Bid.visitChargePKR`, 0 = free visit; range per market `Market.visitChargeMin/Max`, Admin > Visit charges). Copied to `Booking.visitChargePKR`.
- At the home the pro may ask a higher price (`POST /api/mobile/bookings/[id]/visit`, model `VisitCharge`): customer accepts (charge waived, booking total updated) or refuses (booking cancelled, customer owes only the visit charge in cash to the pro). Pro marks received, customer confirms or disputes.
- The pro keeps all of it: **no commission and no accounting entries** (Servigic receives nothing). Records only.

## Address search
- `src/lib/addressSearch.ts`: Google Places (New) Autocomplete + Place Details (Essentials fields only) through `/api/places/{search,details}`, counted per month in `AddressSearchUsage` and stopped at `GOOGLE_AUTOCOMPLETE_MONTHLY_LIMIT` / `GOOGLE_PLACE_DETAILS_MONTHLY_LIMIT` (default 9000, under Google's 10,000 free). Then free OpenStreetMap search (Photon). Never call Google from the apps directly.
- "Oldest app allowed" is per app (`SiteSettings.minVersionCustomer` / `minVersionPro`); `minAndroidVersionCode` is no longer read.

## Guarantee, verified badges, price guide, WhatsApp booking, voice, urgent, Roman Urdu
- Flags (all in `src/lib/features.ts`, sent to the apps as `app.features` by /api/mobile/config): `FEATURE_GUARANTEE` (+ `GUARANTEE_DAYS`, `GUARANTEE_PRO_RESPONSE_HOURS`), `FEATURE_PRO_VERIFICATION`, `FEATURE_PRICE_GUIDE` (+ `PRICE_GUIDE_MIN_JOBS`), `FEATURE_WHATSAPP_BOOKING` (+ `WHATSAPP_BUSINESS_NUMBER`), `FEATURE_VOICE_PROBLEM`, `FEATURE_ROMAN_URDU`, `FEATURE_URGENT_BOOKING` (+ `URGENT_NO_OFFER_MIN`, default 10).
- Guarantee: `src/lib/guarantee.ts`, model `GuaranteeClaim` (one per booking), admin queue `/admin/guarantee`. Pay decision is a record only (no wallet entries). Overdue pro responses are escalated by the job-health cron (now every 5 minutes).
- Private files (`src/lib/privateFiles.ts`): voice notes, CNIC/police images, claim photos are uploaded private and shown via signed URLs; admins open KYC images through `/api/admin/kyc/[providerId]` (logged in `KycViewLog`). The selfie stays public (it is the pro's photo). Police badge = `policeVerifiedAt`, separate from `verificationLevel` (commission).
- Fair price guide: `src/lib/fairPrice.ts`, model `PriceGuideItem`, editor `/admin/price-guide`, nightly `/api/cron/price-guide` (25th-75th percentile of 90 days of completed bookings). Not the same as `PriceBenchmark` / `priceGuide.ts` (customer offer hints).
- Jobs: `Job.source` (app/website/whatsapp/admin), voice note fields, `bookingType`/`preferredDate`/`preferredSlot` (normal maps to SCHEDULED + scheduledAt, urgent to EMERGENCY).
- Apps: Roman Urdu locale `ur-Latn` (`locales/ur-Latn.ts`, shared by both apps; DB enum value `ur_Latn`). Both apps record audio (RECORD_AUDIO, since Pro 51: the bid voice note); the microphone is declared not required (`plugins/withOptionalMicrophone.js`) so Play doesn't hide the apps from devices without one. The Customer app also declares camera/autofocus not required (photos can come from the gallery); the Pro app keeps the camera required (face check at every open).

## Pro city and sign-up
- Pro 53+ asks the work country and city at sign-up (list from `/api/mobile/cities`, switched-on zones, main city first). `marketForCountry` prefers the country's main city (`countryProfile` order), never simply the first zone listed.
- A pro without a work pin gets his city and a starting pin from his live GPS (`/api/mobile/provider/location`). Job alerts need a work pin AND `user.city` equal to the job's city.
- Pro 53 signs the pro in right after the OTP code (photos picked at sign-up upload after sign-in). The ID photo check asks "retake or use anyway" instead of refusing.
