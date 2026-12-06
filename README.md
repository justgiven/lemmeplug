# LemmePlug: launch version (MVP)

A mobile-first marketplace for Zimbabwe on the Allegro model: many verified sellers, one checkout, money held in escrow until the buyer confirms delivery, and WhatsApp + email messages to both buyer and seller on every successful payment.

Built with **Next.js 16 (App Router, server actions)**, **PostgreSQL**, and plain SQL (no ORM). It is an installable web app (PWA), light theme by default, with dark and "follow my phone" themes.

## What works today

**Buyers**
- Sign in with phone number + one-time code (sent on WhatsApp, SMS fallback). Diaspora numbers work.
- Home feed, categories, search with filters (city, condition, price range) and sorting.
- Product page: photos, USD price with ZiG at the official rate, stock, seller rating and completed sales, delivery options and prices, share to WhatsApp, save to wishlist.
- Cart with items from several sellers, one checkout, one payment, split into one order per seller.
- Delivery per seller: courier to the door, partner pickup point, or the seller's own delivery.
- Saved addresses, including "send to family" addresses for diaspora buyers.
- Pay with EcoCash, OneMoney (USSD prompt on the phone), InnBucks or card (Paynow page), or pay on delivery (Harare and Bulawayo, up to $100).
- Order tracking with history, courier tracking link, confirm delivery, open a dispute, review the seller (only after a completed order).
- Chat with the seller. Phone numbers typed in chat are hidden until there is an order between the two.
- Account: name, email, theme, WhatsApp/email preferences, low-data mode (no photos in lists), account deletion.

**Sellers**
- Apply to sell with national ID or company registration number (KYC); admin approves.
- Add and edit listings with up to 8 photos from the phone (shrunk to ~100 KB WebP in the browser before upload), options such as size and colour, stock count, pause.
- Order inbox, printable shipping label, mark shipped (with tracking link), mark delivered.
- Choose delivery methods offered, payout to EcoCash or bank.
- Dashboard: orders and sales for 30 days, balance, rating. Payouts page with money on hold, available balance, withdrawal, history.

**Admin** (`/admin`)
- Approve, reject or suspend sellers. Hide or remove listings.
- All orders with payment reference, escrow state and commission.
- Dispute centre with the buyer's reason, shipping dates, tracking link and chat log; refund buyer or pay seller.
- Payout queue (mark sent or failed; failed returns money to the seller's balance).
- Fraud flags: new accounts with big or many orders, repeat disputers (buyers and sellers), repeated failed payments.
- Settings: ZiG rate, delivery prices, commission per category, pickup points.

**Money flow**
1. Buyer pays → checkout `paid`, each order `paid` with escrow `held`, stock reserved.
2. Within the same request: buyer receipt and seller "paid order, ship now" alert, each on **WhatsApp and email** (SMS if WhatsApp fails).
3. Seller ships → buyer told on WhatsApp + email. Seller or courier marks delivered.
4. Buyer confirms, or 3 days pass with no dispute → escrow `released`, seller balance credited with items + delivery − commission.
5. Dispute → money stays held until admin refunds or releases.
6. Unpaid checkouts are cancelled after 2 hours and stock is returned.

## Run it locally

Needs Node 20+ and PostgreSQL 14+.

```bash
npm install
cp .env.example .env.local          # defaults work for local testing
createdb lemmeplug                  # or use the DATABASE_URL you set
npm run db:migrate
npm run db:seed                     # demo categories, sellers, 16 listings, pickup points
npm run dev                         # http://localhost:3000
```

Demo accounts (with `DEV_MODE=true` the sign-in code is shown on screen):

| Who | Phone |
|---|---|
| Admin | 0770000001 |
| Buyer | 0770000002 |
| Sellers | 0770000010, 0770000011, 0770000012 |

With no Paynow keys, checkout uses a built-in **sandbox** page with Approve / Decline buttons. With no WhatsApp/SMTP/SMS keys, every message goes to the **dev outbox** at `/dev/outbox`, so you can read exactly what buyers and sellers would get.

End-to-end test (app running, `npm run build && npm start`): `node tests/e2e.mjs`. It drives a real browser through buying from two sellers, sandbox payment, receipts on both channels, shipping, delivery confirmation, escrow release, dispute and refund, seller payout, pay on delivery, chat masking and themes.

## Going live: accounts you need

All are switched on by filling in `.env.local`; no code changes.

| Service | What to set | Notes |
|---|---|---|
| **Paynow** | `PAYNOW_INTEGRATION_ID`, `PAYNOW_INTEGRATION_KEY`, `PAYNOW_AUTH_EMAIL` | Needs a Zimbabwean registered company and merchant account. Enable EcoCash and OneMoney on the integration. Test numbers: 0771111111 success, 0773333333 cancelled. Set `APP_URL` to the public https address so Paynow can reach `/api/paynow/result`. |
| **WhatsApp Cloud API** (Meta) | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_BUYER_RECEIPT`, `WHATSAPP_TEMPLATE_SELLER_NEW_ORDER` | Business-initiated messages must use approved **utility** templates. Buyer receipt template body parameters, in order: name, order number, amount, shop name, delivery method. Seller template: order number, items, deliver-to, ship-by date. Without templates the app sends free text, which only works inside a 24-hour chat window. |
| **Email** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Any SMTP provider (Amazon SES, Brevo, Mailgun…). Set SPF/DKIM on your domain. |
| **SMS fallback** | `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER_ID` | Africa's Talking. Used when WhatsApp fails or the user turned WhatsApp off. |

Before launch, also: set `DEV_MODE=false`, long random `APP_SECRET` and `CRON_SECRET`, your admin phone in `ADMIN_PHONES`, and call `/api/cron` every 10 minutes with header `x-cron-secret` (escrow auto-release, abandoned payments, message retries).

## Deploying

Any Node host with PostgreSQL works (Railway, Render, Fly.io, a VPS, or AWS Cape Town / Johannesburg for lower latency to Zimbabwe). Store uploaded photos on a persistent disk (`UPLOAD_DIR`) or swap `app/api/upload` to S3/R2 before running more than one server.

## Not built yet (from the brief's later phases or needing outside accounts)

- Google and email sign-in (phone + code only for now).
- Native Android/iPhone apps (the PWA installs from the browser today).
- Shona and Ndebele translations.
- Push notifications and in-app inbox (WhatsApp/email/SMS are done).
- Automatic refunds through Paynow (Paynow refunds are done from the merchant dashboard; admin marks them here).
- Courier API bookings and live courier tracking (sellers paste the courier's tracking link).
- Phase 2+: price-drop alerts, coupons and flash deals, "Smart" delivery membership, bulk upload, sponsored listings, seller levels, staff accounts, ZIMRA reports, support desk.

## Layout

```
app/            pages and server actions (buyer, /seller, /admin, /api)
components/     shared UI
lib/            db, auth (OTP + sessions), orders (checkout, escrow, disputes, payouts),
                payments + paynow, notify (WhatsApp, email, SMS), money, catalog
db/             SQL migrations
scripts/        migrate and seed
tests/e2e.mjs   browser test of the full flow
```
