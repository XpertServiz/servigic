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
