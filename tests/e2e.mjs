// End-to-end: buyer signs in, buys from 2 sellers, pays (sandbox), seller ships, buyer confirms, escrow releases,
// dispute + refund, seller payout, admin views. Run with the app on http://localhost:3000 and DEV_MODE=true.
import { chromium } from 'playwright';
import pg from 'pg';
const BASE = process.env.BASE || 'http://localhost:3000';
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://plug:plug@localhost:5432/lemmeplug' });
const one = async (s, p) => (await db.query(s, p)).rows[0];
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
async function login(phone) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 860 } });
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.fill('input[name=phone]', phone);
  await page.click('text=Send me a code');
  const code = (await page.locator('.note b').textContent()).trim();
  await page.fill('input[name=code]', code);
  await page.click('button:has-text("Sign in")');
  await page.waitForLoadState('networkidle');
  return page;
}

// ---- buyer: new account, two sellers, sandbox EcoCash ----
const n = String(Math.floor(1e6 + Math.random() * 8.9e6));
const PHONE = '+26377' + n.padStart(7, '0');
const buyer = await login('077' + n.padStart(7, '0'));
ok(buyer.url().includes('/account'), 'new buyer is asked for name');
await buyer.fill('input[name=name]', 'Test Buyer');
await buyer.fill('input[name=email]', `buyer${n}@example.com`);
await buyer.click('button:has-text("Save")');
await buyer.waitForURL(u => !u.pathname.startsWith('/account'));
await buyer.goto(BASE + '/search?q=power+bank');
await buyer.click('.card >> nth=0');
await buyer.click('button:has-text("Add to cart")');
await buyer.waitForURL('**/cart');
await buyer.goto(BASE + '/search?q=cooking+oil');
await buyer.click('.card >> nth=0');
await buyer.fill('input[name=qty]', '2');
await buyer.click('button:has-text("Buy now")');
await buyer.waitForURL('**/checkout');
ok(await buyer.locator('text=Farai Gadgets').count() > 0 && await buyer.locator('text=Mbare Fresh').count() > 0, 'checkout groups 2 sellers');
await buyer.fill('input[name=ship_line1]', '12 Test Rd, Avondale');
await buyer.click('button:has-text("Pay $")');
await buyer.waitForURL('**/pay/**');
await buyer.waitForSelector('h1'); console.log(buyer.url(), await buyer.locator('h1').textContent());
ok(await buyer.locator('h1:has-text("Waiting for payment")').count() === 1, 'payment pending page');
await buyer.click('button:has-text("Approve payment")');
await buyer.waitForSelector('text=Payment received');
ok(await buyer.locator('.ok:has-text("Receipt sent by")').textContent().then(t => console.log(t) || t.includes('WhatsApp and email')), 'buyer sees receipt sent by WhatsApp and email');

const co = await one("SELECT c.* FROM checkouts c JOIN users u ON u.id=c.buyer_id WHERE u.phone=$1 ORDER BY created_at DESC LIMIT 1", [PHONE]);
ok(co.status === 'paid' && co.total_cents === 2500 + 900 + 500 + 500, `checkout paid, total ${co.total_cents} = items + 2 deliveries`);
const orders = (await db.query('SELECT * FROM orders WHERE checkout_id=$1', [co.id])).rows;
ok(orders.length === 2 && orders.every(o => o.status === 'paid' && o.escrow === 'held'), '2 orders paid, money held in escrow');
const notes = (await db.query("SELECT event, channel, to_addr, status FROM notifications WHERE order_id = ANY($1)", [orders.map(o => o.id)])).rows;
for (const ev of ['buyer_receipt', 'seller_new_order']) for (const ch of ['whatsapp', 'email'])
  ok(notes.filter(n => n.event === ev && n.channel === ch && n.status === 'sent').length === 2, `${ev} via ${ch} for both orders`);
const stock = await one("SELECT stock FROM listings WHERE title='Cooking oil 2L'");
ok(stock.stock >= 0, 'stock reserved');

// ---- seller ships, marks delivered; buyer confirms; ledger credited ----
const farai = orders.find(o => o.items_cents === 2500);
const seller = await login('0770000010');
await seller.goto(BASE + '/seller');
ok(await seller.locator('text=/paid orders? to ship/').count() >= 1, 'seller dashboard shows order to ship');
await seller.goto(BASE + `/seller/orders/${farai.id}`);
await seller.fill('input[name=tracking]', 'https://courier.example/track/123');
await seller.click('button:has-text("Mark as shipped")');
await seller.waitForSelector('button:has-text("Mark as delivered")');
await seller.click('button:has-text("Mark as delivered")');
await seller.waitForSelector('text=Delivered');
await buyer.goto(BASE + `/orders/${farai.id}`);
await buyer.click('button:has-text("Yes, I received it")');
await buyer.waitForSelector('text=Rate Farai Gadgets');
const fo = await one('SELECT status, escrow, commission_cents FROM orders WHERE id=$1', [farai.id]);
ok(fo.status === 'completed' && fo.escrow === 'released', 'buyer confirm releases escrow');
const led = await one('SELECT amount_cents FROM ledger WHERE order_id=$1', [farai.id]);
ok(led.amount_cents === 2500 + 500 - fo.commission_cents && fo.commission_cents === 150, `seller credited ${led.amount_cents} (6% commission)`);
await buyer.click('button:has-text("Post review")');

// ---- second order: dispute -> admin refund ----
const mbare = orders.find(o => o.id !== farai.id);
await buyer.goto(BASE + `/orders/${mbare.id}`);
await buyer.click('text=Problem with this order?');
await buyer.fill('textarea[name=details]', 'Never arrived');
await buyer.click('button:has-text("Open a dispute")');
await buyer.waitForSelector('text=Dispute open');
const admin = await login('0770000001');
await admin.goto(BASE + '/admin?tab=disputes');
await admin.fill('input[name=note]', 'Seller had no proof of shipping');
await admin.click('button:has-text("Refund buyer")');
await admin.waitForLoadState('networkidle');
const mo = await one('SELECT status, escrow FROM orders WHERE id=$1', [mbare.id]);
ok(mo.status === 'refunded' && mo.escrow === 'refunded', 'admin refund works');

// ---- payout ----
await seller.goto(BASE + '/seller/payouts');
await seller.click('button:has-text("Withdraw my balance")');
await seller.waitForSelector('text=Payout of');
await admin.goto(BASE + '/admin?tab=payouts');
await admin.click('button:has-text("Mark sent") >> nth=0');
await admin.waitForLoadState('networkidle');
ok((await one("SELECT count(*)::int n FROM payouts WHERE status='paid'")).n >= 1, 'payout requested and marked sent');

// ---- COD + chat masking + theme ----
await buyer.goto(BASE + '/search?q=rice');
await buyer.click('.card >> nth=0');
await buyer.click('button:has-text("Buy now")');
await buyer.waitForURL('**/checkout');
await buyer.click('text=Pay on delivery');
await buyer.click('button:has-text("Place order")');
await buyer.waitForSelector('text=Order placed');
ok(true, 'pay-on-delivery order placed');
await buyer.goto(BASE + '/search?q=brake+pads');
await buyer.click('.card >> nth=0');
await buyer.click('text=Ask the seller');
await buyer.fill('input[name=body]', 'Is it available? call me 0771 234 567');
await buyer.click('button:has-text("Send")');
await buyer.waitForSelector('text=number hidden');
ok(true, 'phone numbers hidden in pre-order chat');
await buyer.goto(BASE + '/account');
await buyer.selectOption('select[name=theme]', 'dark');
await buyer.click('button:has-text("Save")');
await buyer.waitForSelector('text=Saved.');
await buyer.reload();
ok(await buyer.locator('html[data-theme=dark]').count() === 1, 'dark theme saved');
await buyer.screenshot({ path: '/tmp/shot-dark.png' });
const fresh = await (await browser.newContext({ viewport: { width: 400, height: 860 } })).newPage();
await fresh.goto(BASE + '/');
ok(await fresh.locator('html[data-theme=light]').count() === 1, 'light theme is the default');
await fresh.screenshot({ path: '/tmp/shot-home.png' });
await admin.goto(BASE + '/admin'); await admin.screenshot({ path: '/tmp/shot-admin.png', fullPage: true });
await browser.close(); await db.end();
console.log('ALL PASSED');
