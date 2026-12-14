# Catering Portal — Scope (working doc)

Status: **SCOPING**, started 2026-12-14. Nothing built yet. The wholesale portal and new website are done, so this can start soon.
Goal: replace the third-party FlexCatering storefront (baltiks.flexcateringhq.com) with our own catering ordering, built in this app.

> Keep this file current as decisions are made. It's how this work carries between machines (Claude's memory does not sync).

---

## 1. What we're replacing

Flex storefront today: 7 categories (Office Hero Packs, Bagged Bagels, Cream Cheese & Spreads, Platters, Full + Mini Sandwich Platters, Drinks), ~50–60 products, dietary tags (V/VG/DF/EF/NF…), pickup or delivery, accounts plus favorites. Bundles: Office Hero 12 bagels + 2 cream cheeses ($28.95), Super Hero 50/10, Mini Hero 6/1, plus a "choose your own" version. Most of Flex's other features aren't needed.

## 2. Requirements (confirmed with Yero)

| Topic | Decision |
|---|---|
| Volume | ~10 orders/day now; must scale as the business grows |
| Locations | **2 active stores: 6801 Forest Hill Ave and 2202 Jefferson Ave, Richmond.** More coming, including a **new central hub** (handles both delivery and pickup). Admin-managed data, never hard-coded |
| Fulfillment | **Delivery always from one central hub; pickup at the chosen store.** Current hub: **6801 Forest Hill Ave** (Jefferson = pickup only) |
| Delivery fee | **Flat** fee (keep as today) |
| Delivery area | **Max drive time** from the hub (e.g. ~20–30 min, setting TBD) |
| Checkout | Guest checkout OK, but always collect name, email, phone, address |
| Payment | Card up front (existing Stripe); **some clients pay by invoice** → reuse wholesale invoicing |
| Customization | Required for core items (Office Hero choose-your-own bagels/spreads, sandwich platters) → Phase 1 |
| Tax-exempt | Needed; make it easy (see §5) |
| Daily print-out | One PDF per location per day with everything on it (see §6) |
| Follow-up | Automatic "how did it go?" plus a configurable next-order offer (see §7) |
| Toast | Nice to have (especially pickups), not required |
| Flex data | Yero can export everything; wants customers to keep their credentials if possible |

## 3. Architecture

- **Same Next.js app + same Supabase project**, catering on its own subdomain (e.g. `catering.baltiksbagel.com`).
- `channel` (wholesale / catering) on customers, products and orders. One admin, one prep sheet, one set of reports.
- **Biggest risk: security rules.** Today's rules assume every logged-in user is a wholesale customer. Public catering users must never see wholesale accounts or pricing. Split the rules carefully and redo the security audit before launch.
- **Hard dependency: production email** (Resend + verified domain + Supabase Auth SMTP). Confirmations, receipts, set-password emails and follow-ups all need it.

### Reused from wholesale
Products and photos, cart, server-side pricing (`priceOrder`), Stripe Checkout (cards + ACH), cutoff logic, status crons, admin orders and order-item editing, invoicing / overdue / credit stop / auto-pay / Check Mailed, reporting and Sheets export, password reset, invoice day-PDF.

### New
Public sign-up (email confirmation, bot check, rate limits), customizable options, locations, time slots, delivery-area check, sales tax, tax-exempt flow, promo codes and offers, follow-up emails, Flex import.

## 4. Locations model

Admin **Locations** page. Each location has:
- Name, address, phone, notification email
- Pickup hours by weekday, closed dates
- Cutoff / lead time (per store)
- Pickup on/off, **delivery hub on/off** (one hub now; built as a switch so a second hub can be added later)
- **Tax rate** (meals tax can differ by city or county)
- Menu availability (all items on by default, can turn off per store)
- Optional capacity per time slot
- Assigned managers (store manager role sees only their store)
- Toast restaurant ID (later)
- Live / hidden (set up a new store ahead of time)

Adding a store automatically adds it to the checkout store picker, the daily print-out, admin filters, reporting and the manager's view.

Routing: pickup → the chosen store. Delivery → the hub (the customer never picks).

### Moving the hub (planned)
A new central delivery hub is coming. It will handle **both delivery and pickup** (hub on + pickup on), so it also appears in the store picker like any other store. Moving the hub must be a setting change, not a code change:
- The hub assignment has an **effective date**. Delivery orders are routed by **delivery date**: orders for dates before the switch stay with the old hub, orders on or after it go to the new hub. That includes orders placed weeks in advance.
- The delivery area (drive time) is measured from whichever hub is in effect on the delivery date. Addresses near the edge may come into or fall out of range when the hub moves.
- The hub's prep sheet and driver run sheet follow the same rule.

### Delivery area by drive time
- Google Places address autocomplete at checkout, plus Google Routes drive time from the hub.
- Within the max drive time → add the flat fee. Outside → message offering pickup at the nearest store.
- Use **typical morning traffic**, not live traffic, so the result doesn't depend on when someone orders.
- If the service is down → allow the order and flag it for admin review.
- Cache the result on saved addresses. Admin can override and enter out-of-area deliveries manually.
- Optional later: delivery minimum, free delivery over $X, map of the area, second hub (send to the closest one).
- Yero needs a Google Cloud account with billing on. Confirm current pricing at setup (should be near zero at this volume).

## 5. Tax & tax-exempt

- Virginia sales tax plus local meals tax, **rate per location**. Accountant to confirm rates and that discounts apply before tax.
- Exempt flow: the customer ticks "tax-exempt" and uploads a certificate → status **Pending** → admin notified → admin approves once (optional expiration date) → tax comes off automatically from then on, and invoices/receipts say "Tax exempt: certificate on file". Admin can also mark a customer exempt directly. Expiring certificates get flagged 30 days ahead.
- First order before approval: charge tax, then refund that order's tax when approved (one-click partial Stripe refund).
- Guests can't claim an exemption (they need an account so the certificate is on file).

## 6. Daily print-out (per location, per day)

Builds on the existing invoice day-PDF (`src/app/admin/invoices/day-pdf/route.ts`):
1. **Summary page:** everything to make (bagels by flavor, spreads, platters; custom picks totaled) and a timeline of orders by time.
2. **Driver run sheet** (hub only): deliveries in time order with address, contact, phone, notes.
3. **For each order:** packing list with checkboxes and options listed, followed by its invoice or paid receipt.

Open: is wholesale all made at the hub? That decides whether wholesale volume goes on the hub's prep summary.

## 7. Follow-up & next-order offer

- An hourly cron sends the email N hours after fulfillment (default: next business day, 10am).
- Email: **one-click rating** (4 faces, no login), personalized order summary, offer, one-click **Reorder**.
- Rating 🙂/😍 → thank-you page plus optional Google review link. Rating 😞/😐 → comment box, **alert to the admin/store manager**, a different (or no) offer.
- **Offer templates** (admin): % off, $ off, free item, free delivery; minimum order, expires after N days, one use. Tied to the customer's email (**applies itself at checkout**) plus a code as backup.
- **Who gets it:** every order / first only / over $X; at most one offer per 30 days; skip if they already have an unused offer or already reordered; option to exclude invoice/corporate clients.
- **Override on a single order:** Skip / Send now / Change offer.
- Includes unsubscribe link and mailing address (CAN-SPAM). Receipts still go to customers who opt out.
- Reporting stays lean: sent, average rating (by location), redemptions, revenue from offers, list of low ratings with comments.
- This means promo codes get built now (also usable for manually handed-out codes).
- SMS is possible later (Twilio; US carrier registration takes weeks).

Open: does a low rating get an automatic offer or a personal follow-up? Every order or only first/occasional customers? Google review prompt yes/no?

## 8. Toast

Toast's docs list order **creation** (POST /orders) as available only to **partner/custom** integrations; standard API access appears read-only. **Action: Yero asks the Toast rep about custom integration access.** If granted: paid pickup orders show up as tickets in that store's Toast. If not: daily print-out plus "today's orders" screen. Not a launch blocker.

## 9. Flex migration

- Import customers, addresses and order history; match guest orders to accounts by email.
- **Keeping passwords:** ask Flex whether they'll export password hashes and which algorithm. Supabase can import **bcrypt/Argon2**. If not possible: on first login, send a "set your password" email (and/or email everyone before launch).

## 10. Phases

| Phase | Contents |
|---|---|
| 0. Decisions | Open questions below, tax rates, Flex export, Toast inquiry, Google Cloud account |
| 1. Core | Locations, catering catalog with custom options, guest and account checkout, time slots per location, delivery (hub, drive-time area, flat fee), tax per location, card payment, pay-by-invoice for approved clients, confirmation emails, admin location filters, daily print-out |
| 2. Onboarding & retention | Flex import plus set-password emails or hash import, saved addresses, reorder, favorites, tax-exempt flow (could move to Phase 1), promo codes, follow-up and offers |
| 3. Store operations | Store manager role, "today's orders" screen per location, capacity limits |
| 4. Toast | Pickup orders sent to each store's Toast (if access granted) |
| Later | Tips, reminder emails, SMS, delivery-area map, second hub |

## 11. Open questions

1. ~~Current hub?~~ **Answered: 6801 Forest Hill Ave is the current hub** (delivery + pickup); Jefferson Ave is pickup only. Still open: rough timing for the new central hub.
2. Hours and cutoff: shared across stores or different? Cutoff time? Longer lead time for big orders?
3. Full catering menu available for pickup at every store?
4. Starting max drive time for delivery; delivery fee amount
5. Is wholesale all made at the hub?
6. Follow-up decisions (§7)
7. Answer from Flex on password export; answer from Toast on API access
