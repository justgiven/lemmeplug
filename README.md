# LemmePlug

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Playwright](https://img.shields.io/badge/Tested_with-Playwright-2EAD33?logo=playwright&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?logo=pwa&logoColor=white)

**Live site:** [lemmeplug.vercel.app](https://lemmeplug.vercel.app)

LemmePlug is an early-stage online marketplace for Zimbabwe. Many verified sellers list their products, buyers pay for items from several sellers in one checkout, and the money is held in escrow until the buyer confirms delivery. It is a launch version (MVP): the core buying, selling and admin flows work, and connecting real payment and messaging accounts needs only configuration.

## Built with

- **Next.js 16** (App Router and server actions): pages and all server-side logic in one app
- **React and TypeScript**: the user interface and typed code across pages, actions and the `lib/` modules
- **PostgreSQL** with plain SQL (no ORM): 22 tables covering users, sellers, listings, orders, escrow and payouts
- **Paynow**: EcoCash, OneMoney, InnBucks and card payments
- **WhatsApp Cloud API, SMTP email and Africa's Talking SMS**: order notifications
- **Playwright**: an end-to-end browser test of the full buying flow
- **PWA** (installable web app) with light, dark and "follow my phone" themes

## Features

**Buyers can**
- Sign in with a phone number and a one-time code sent on WhatsApp, with SMS as a fallback (diaspora numbers work)
- Browse the home feed and categories, and search with filters for city, condition and price
- See prices in USD with the ZiG equivalent at the official rate
- Fill one cart from several sellers, pay once, and get one order per seller
- Choose courier delivery, a pickup point, or the seller's own delivery
- Save addresses, including "send to family" addresses for buyers abroad
- Pay by EcoCash, OneMoney, InnBucks or card, or pay on delivery in Harare and Bulawayo (up to $100)
- Track orders, confirm delivery, open a dispute, and review a seller after a completed order
- Chat with sellers, with phone numbers hidden until there is an order between them
- Turn on low-data mode, which hides photos in lists

**Sellers can**
- Apply with a national ID or company registration number, then wait for admin approval
- Add listings with up to 8 photos, which are shrunk to about 100 KB in the browser before upload
- Manage orders, print shipping labels, and mark orders shipped or delivered
- See 30-day sales, their balance and rating, and withdraw to EcoCash or a bank

**Admins can**
- Approve, reject or suspend sellers, and hide or remove listings
- Settle disputes using the order history and chat log, by refunding the buyer or paying the seller
- Run the payout queue and review fraud flags (big or many orders from new accounts, repeat disputers, repeated failed payments)
- Set the ZiG rate, delivery prices, commission per category and pickup points

## How it's built

- **One payment, many orders.** A checkout is paid once and then split into one order per seller, each with its own delivery and escrow state.
- **Escrow as a state machine.** Paid money is `held`. It is `released` to the seller when the buyer confirms delivery or after 3 days with no dispute, and it stays held during a dispute until an admin decides. Unpaid checkouts are cancelled after 2 hours and their stock is returned.
- **Payments are double-checked.** The amount Paynow reports is compared with the order total, and a mismatch is flagged instead of being accepted.
- **Works without outside accounts.** With no Paynow keys, checkout uses a built-in sandbox with Approve and Decline buttons. With no WhatsApp, email or SMS keys, every message goes to a dev outbox at `/dev/outbox`, so the whole app can be tested locally.
- **Scheduled jobs** behind a protected `/api/cron` endpoint handle escrow release, abandoned payments and message retries.

```
app/            pages and server actions (buyer, /seller, /admin, /api)
components/     shared UI
lib/            db, auth (OTP + sessions), orders (checkout, escrow, disputes, payouts),
                payments + paynow, notify (WhatsApp, email, SMS), money, catalog
db/             SQL migrations
scripts/        migrate and seed
tests/e2e.mjs   browser test of the full flow
```

## What I learned

- **Copying fixes teaches how, not why.** Pasting in a fix can make something work without showing why it works.
- **Reading real code beats another tutorial.** Working through a real codebase taught me more than following another tutorial.

## Future improvements

- Google and email sign-in (phone and code only for now)
- Native Android and iPhone apps (the PWA installs from the browser today)
- Shona and Ndebele translations
- Push notifications and an in-app inbox
- Automatic refunds through Paynow (refunds are currently made in the Paynow dashboard and marked by an admin)
- Courier bookings and live tracking through courier APIs (sellers paste a tracking link today)
- Later: price-drop alerts, coupons and flash deals, bulk upload, sponsored listings, seller levels, staff accounts and ZIMRA tax reports

## Getting started

### Run it locally

You need Node 20+ and PostgreSQL 14+.

```bash
npm install
cp .env.example .env.local          # the defaults work for local testing
createdb lemmeplug                  # or use the DATABASE_URL you set
npm run db:migrate
npm run db:seed                     # demo categories, sellers, 16 listings, pickup points
npm run dev                         # http://localhost:3000
```

Demo accounts (with `DEV_MODE=true`, the sign-in code is shown on screen):

| Who | Phone |
|---|---|
| Admin | 0770000001 |
| Buyer | 0770000002 |
| Sellers | 0770000010, 0770000011, 0770000012 |

### Run the tests

With the app built and running (`npm run build && npm start`), run `node tests/e2e.mjs`. It drives a real browser through buying from two sellers, sandbox payment, receipts, shipping, delivery confirmation, escrow release, a dispute and refund, a seller payout, pay on delivery, chat masking and themes.

### Going live

Every service is switched on by filling in `.env.local`. No code changes are needed.

| Service | What to set | Notes |
|---|---|---|
| **Paynow** | `PAYNOW_INTEGRATION_ID`, `PAYNOW_INTEGRATION_KEY`, `PAYNOW_AUTH_EMAIL` | Needs a Zimbabwean registered company and merchant account. Enable EcoCash and OneMoney on the integration. Test numbers: 0771111111 succeeds, 0773333333 is cancelled. Set `APP_URL` to the public https address so Paynow can reach `/api/paynow/result`. |
| **WhatsApp Cloud API** (Meta) | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_BUYER_RECEIPT`, `WHATSAPP_TEMPLATE_SELLER_NEW_ORDER` | Messages the business starts must use approved **utility** templates. Buyer receipt parameters, in order: name, order number, amount, shop name, delivery method. Seller template: order number, items, deliver-to, ship-by date. Without templates the app sends free text, which only works inside a 24-hour chat window. |
| **Email** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Any SMTP provider (Amazon SES, Brevo, Mailgun…). Set SPF and DKIM on your domain. |
| **SMS fallback** | `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER_ID` | Africa's Talking. Used when WhatsApp fails or the user has turned WhatsApp off. |

Before launch, also set `DEV_MODE=false`, long random values for `APP_SECRET` and `CRON_SECRET`, and your admin phone in `ADMIN_PHONES`. Call `/api/cron` every 10 minutes with the header `x-cron-secret`.

### Deploying

Any Node host with PostgreSQL works (Railway, Render, Fly.io, a VPS, or AWS Cape Town for lower latency to Zimbabwe). Store uploaded photos on a persistent disk (`UPLOAD_DIR`), or switch `app/api/upload` to S3 or R2 storage before running more than one server.
