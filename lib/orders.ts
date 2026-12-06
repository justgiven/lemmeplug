import crypto from 'node:crypto';
import type pg from 'pg';
import { q, one, tx, setting } from './db';
import { usd, commission, DELIVERY_DEFAULTS, type DeliveryMethod } from './money';
import { sendBoth } from './notify';

export const DISPUTE_DAYS = 3;          // buyer has 3 days after delivery to confirm or dispute
export const AUTO_COMPLETE_SHIPPED_DAYS = 14; // if never marked delivered
export const SHIP_WITHIN_DAYS = 2;
export const COD_LIMIT_CENTS = 10000;   // $100 pay-on-delivery cap (guess)
export const COD_CITIES = ['Harare', 'Bulawayo'];

const rand = (n: number) => crypto.randomInt(10 ** (n - 1), 10 ** n).toString();

export async function deliveryPrices(): Promise<Record<DeliveryMethod, number>> {
  const raw = await setting('delivery_prices', JSON.stringify(DELIVERY_DEFAULTS));
  return { ...DELIVERY_DEFAULTS, ...JSON.parse(raw) };
}

export type CheckoutInput = {
  buyerId: string;
  method: 'ecocash' | 'innbucks' | 'onemoney' | 'card' | 'cod';
  payPhone?: string | null;
  ship: { name: string; phone: string; city: string; line1: string };
  /** delivery choice per seller id */
  delivery: Record<string, { method: DeliveryMethod; pickupPointId?: number | null }>;
};

async function event(c: pg.PoolClient | null, orderId: string, kind: string, note = '') {
  const sql = 'INSERT INTO order_events(order_id, kind, note) VALUES ($1,$2,$3)';
  if (c) await c.query(sql, [orderId, kind, note]); else await q(sql, [orderId, kind, note]);
}

/** Turn the buyer's cart into one checkout + one order per seller. Reserves stock. */
export async function createCheckout(inp: CheckoutInput): Promise<{ checkoutId: string; ref: string; total: number }> {
  const prices = await deliveryPrices();
  return tx(async c => {
    const { rows: items } = await c.query(
      `SELECT ci.qty, l.id, l.title, l.price_cents, l.stock, l.seller_id, l.category, l.status, cat.commission_bps, s.status seller_status
         FROM cart_items ci JOIN listings l ON l.id=ci.listing_id JOIN categories cat ON cat.slug=l.category
         JOIN sellers s ON s.user_id=l.seller_id
        WHERE ci.user_id=$1 FOR UPDATE OF l`, [inp.buyerId]);
    if (!items.length) throw new Error('Your cart is empty.');
    for (const it of items) {
      if (it.status !== 'active' || it.seller_status !== 'approved') throw new Error(`"${it.title}" is no longer available.`);
      if (it.stock < it.qty) throw new Error(`Only ${it.stock} left of "${it.title}".`);
      if (it.seller_id === inp.buyerId) throw new Error('You cannot buy your own listing.');
    }
    const bySeller = new Map<string, any[]>();
    for (const it of items) bySeller.set(it.seller_id, [...(bySeller.get(it.seller_id) || []), it]);

    let total = 0;
    const plan: any[] = [];
    for (const [sellerId, its] of bySeller) {
      const d = inp.delivery[sellerId] || { method: 'courier' };
      if (d.method === 'pickup' && !d.pickupPointId) throw new Error('Choose a pickup point.');
      const itemsCents = its.reduce((a, i) => a + i.price_cents * i.qty, 0);
      const comm = its.reduce((a, i) => a + commission(i.price_cents * i.qty, i.commission_bps), 0);
      const del = prices[d.method];
      total += itemsCents + del;
      plan.push({ sellerId, its, d, itemsCents, comm, del });
    }
    if (inp.method === 'cod') {
      if (total > COD_LIMIT_CENTS) throw new Error(`Pay on delivery is limited to ${usd(COD_LIMIT_CENTS)} per order.`);
      if (!COD_CITIES.includes(inp.ship.city)) throw new Error(`Pay on delivery is only available in ${COD_CITIES.join(' and ')} for now.`);
    }
    const ref = 'C' + rand(9);
    const { rows: [co] } = await c.query(
      `INSERT INTO checkouts(ref, buyer_id, total_cents, method, pay_phone, status, provider)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [ref, inp.buyerId, total, inp.method, inp.payPhone || null, inp.method === 'cod' ? 'cod' : 'pending',
       inp.method === 'cod' ? 'cod' : (process.env.PAYNOW_INTEGRATION_ID ? 'paynow' : 'sandbox')]);
    for (const p of plan) {
      const { rows: [o] } = await c.query(
        `INSERT INTO orders(number, checkout_id, buyer_id, seller_id, items_cents, delivery_cents, commission_cents,
                            delivery_method, pickup_point_id, ship_name, ship_phone, ship_city, ship_line1)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        ['LP' + rand(7), co.id, inp.buyerId, p.sellerId, p.itemsCents, p.del, p.comm, p.d.method,
         p.d.method === 'pickup' ? p.d.pickupPointId : null, inp.ship.name, inp.ship.phone, inp.ship.city, inp.ship.line1]);
      for (const i of p.its) {
        await c.query('INSERT INTO order_items(order_id, listing_id, title, price_cents, qty) VALUES ($1,$2,$3,$4,$5)',
          [o.id, i.id, i.title, i.price_cents, i.qty]);
        await c.query('UPDATE listings SET stock=stock-$2 WHERE id=$1', [i.id, i.qty]);
      }
      await event(c, o.id, 'created', `Checkout ${ref}`);
    }
    await c.query('DELETE FROM cart_items WHERE user_id=$1', [inp.buyerId]);
    return { checkoutId: co.id, ref, total };
  });
}

/** Payment succeeded (Paynow callback/poll, sandbox) or COD confirmed. Idempotent. Sends receipts within the request. */
export async function markCheckoutPaid(checkoutId: string, providerRef?: string): Promise<boolean> {
  const changed = await tx(async c => {
    const { rows } = await c.query(
      `UPDATE checkouts SET status = CASE WHEN status='cod' THEN 'cod' ELSE 'paid' END, provider_ref=coalesce($2, provider_ref), paid_at=now()
        WHERE id=$1 AND (status='pending' OR (status='cod' AND paid_at IS NULL)) RETURNING method`, [checkoutId, providerRef ?? null]);
    if (!rows.length) return false;
    const cod = rows[0].method === 'cod';
    const { rows: orders } = await c.query(
      `UPDATE orders SET status='paid', escrow=$2, ship_by=now() + interval '${SHIP_WITHIN_DAYS} days'
        WHERE checkout_id=$1 AND status='awaiting_payment' RETURNING id`, [checkoutId, cod ? 'cod' : 'held']);
    for (const o of orders) await event(c, o.id, cod ? 'confirmed_cod' : 'paid', cod ? 'Pay on delivery' : 'Payment held in escrow');
    return true;
  });
  if (changed) await notifyPaid(checkoutId);
  return changed;
}

export async function markCheckoutFailed(checkoutId: string, reason = 'Payment failed') {
  await tx(async c => {
    const { rows } = await c.query("UPDATE checkouts SET status='failed' WHERE id=$1 AND status='pending' RETURNING id", [checkoutId]);
    if (!rows.length) return;
    const { rows: orders } = await c.query(
      "UPDATE orders SET status='cancelled' WHERE checkout_id=$1 AND status='awaiting_payment' RETURNING id", [checkoutId]);
    for (const o of orders) {
      await c.query('UPDATE listings l SET stock=l.stock+oi.qty FROM order_items oi WHERE oi.order_id=$1 AND oi.listing_id=l.id', [o.id]);
      await event(c, o.id, 'cancelled', reason);
    }
  });
}

const METHOD_LABEL: Record<string, string> = { own: "Seller's own delivery", courier: 'Courier to your door', pickup: 'Pickup point' };
const PAY_LABEL: Record<string, string> = { ecocash: 'EcoCash', innbucks: 'InnBucks', onemoney: 'OneMoney', card: 'Card', cod: 'Pay on delivery' };

async function orderBundle(orderId: string) {
  const o = await one<any>(
    `SELECT o.*, s.shop_name, su.phone seller_phone, su.email seller_email, su.whatsapp_opt_in s_wa, su.email_opt_in s_em,
            bu.name buyer_name, bu.phone buyer_phone, bu.email buyer_email, bu.whatsapp_opt_in b_wa, bu.email_opt_in b_em,
            c.method pay_method, c.ref checkout_ref, pp.name pickup_name, pp.address pickup_address
       FROM orders o JOIN sellers s ON s.user_id=o.seller_id JOIN users su ON su.id=o.seller_id
       JOIN users bu ON bu.id=o.buyer_id JOIN checkouts c ON c.id=o.checkout_id
       LEFT JOIN pickup_points pp ON pp.id=o.pickup_point_id WHERE o.id=$1`, [orderId]);
  const items = await q<any>('SELECT title, qty, price_cents FROM order_items WHERE order_id=$1', [orderId]);
  return { o, items };
}

const itemLines = (items: any[]) => items.map(i => `• ${i.qty} × ${i.title} — ${usd(i.price_cents * i.qty)}`).join('\n');
const shipTo = (o: any) => o.delivery_method === 'pickup'
  ? `${METHOD_LABEL.pickup}: ${o.pickup_name}, ${o.pickup_address}`
  : `${METHOD_LABEL[o.delivery_method]}: ${o.ship_name}, ${o.ship_line1}, ${o.ship_city}, ${o.ship_phone}`;
const dateStr = (d: Date) => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Harare' });

/** Buyer receipt + seller "paid order, ship now" alert, each on WhatsApp AND email. */
export async function notifyPaid(checkoutId: string) {
  const orders = await q<{ id: string }>('SELECT id FROM orders WHERE checkout_id=$1', [checkoutId]);
  const app = process.env.APP_URL || '';
  await Promise.allSettled(orders.map(async ({ id }) => {
    const { o, items } = await orderBundle(id);
    const total = o.items_cents + o.delivery_cents;
    const cod = o.pay_method === 'cod';
    await sendBoth({
      event: cod ? 'buyer_order_confirmed' : 'buyer_receipt', userId: o.buyer_id, orderId: o.id,
      phone: o.buyer_phone, email: o.buyer_email, waOptIn: o.b_wa, emailOptIn: o.b_em,
      subject: cod ? `Order ${o.number} confirmed` : `Payment received: order ${o.number}`,
      body: (cod
        ? `Order ${o.number} is confirmed. Pay ${usd(total)} when it arrives.\n\n`
        : `Payment received. Thank you!\n\nOrder ${o.number}\nPaid ${usd(total)} by ${PAY_LABEL[o.pay_method]} (ref ${o.checkout_ref})\n\n`) +
        `${itemLines(items)}\nDelivery: ${usd(o.delivery_cents)}\n\nSeller: ${o.shop_name}\n${shipTo(o)}\n\n` +
        (cod ? '' : `Your money is held safely until you confirm delivery.\n`) + `Track it: ${app}/orders/${o.id}`,
      template: { name: process.env.WHATSAPP_TEMPLATE_BUYER_RECEIPT, params: [o.buyer_name || 'there', o.number, usd(total), o.shop_name, METHOD_LABEL[o.delivery_method]] },
    });
    await sendBoth({
      event: 'seller_new_order', userId: o.seller_id, orderId: o.id,
      phone: o.seller_phone, email: o.seller_email, waOptIn: o.s_wa, emailOptIn: o.s_em,
      subject: `${cod ? 'New order' : 'Paid order'} ${o.number}: ship by ${dateStr(o.ship_by)}`,
      body: `${cod ? 'New pay-on-delivery order — collect ' + usd(total) + ' on delivery.' : 'New PAID order. Please ship now.'}\n\nOrder ${o.number}\n${itemLines(items)}\n\n` +
        `Deliver to: ${shipTo(o)}\nShip by: ${dateStr(o.ship_by)}\n\nOpen the order: ${app}/seller/orders/${o.id}`,
      template: { name: process.env.WHATSAPP_TEMPLATE_SELLER_NEW_ORDER, params: [o.number, items.map(i => `${i.qty}x ${i.title}`).join(', '), shipTo(o), dateStr(o.ship_by)] },
    });
  }));
}

async function notifyBuyer(orderId: string, event: string, subject: string, body: string) {
  const { o } = await orderBundle(orderId);
  await sendBoth({ event, userId: o.buyer_id, orderId, phone: o.buyer_phone, email: o.buyer_email, waOptIn: o.b_wa, emailOptIn: o.b_em,
    subject, body: `${body}\n\n${process.env.APP_URL || ''}/orders/${orderId}` });
}
async function notifySeller(orderId: string, event: string, subject: string, body: string) {
  const { o } = await orderBundle(orderId);
  await sendBoth({ event, userId: o.seller_id, orderId, phone: o.seller_phone, email: o.seller_email, waOptIn: o.s_wa, emailOptIn: o.s_em,
    subject, body: `${body}\n\n${process.env.APP_URL || ''}/seller/orders/${orderId}` });
}

// ---------- state transitions ----------
async function transition(orderId: string, from: string[], set: string, kind: string, note = '', extra: unknown[] = []) {
  const r = await one<any>(`UPDATE orders SET ${set} WHERE id=$1 AND status = ANY($2) RETURNING *`, [orderId, from, ...extra]);
  if (!r) throw new Error('This order cannot be changed right now.');
  await event(null, orderId, kind, note);
  return r;
}

export async function markShipped(orderId: string, sellerId: string, trackingUrl: string) {
  const own = await one('SELECT 1 FROM orders WHERE id=$1 AND seller_id=$2', [orderId, sellerId]);
  if (!own) throw new Error('Not your order');
  const o = await transition(orderId, ['paid'], "status='shipped', shipped_at=now(), tracking_url=nullif($3,'')", 'shipped', trackingUrl, [trackingUrl]);
  await notifyBuyer(orderId, 'buyer_shipped', `Order ${o.number} is on its way`,
    `Order ${o.number} has been shipped.${trackingUrl ? `\nTrack: ${trackingUrl}` : ''}`);
}

export async function markDelivered(orderId: string, byUser: { id: string; role: string }) {
  const own = await one('SELECT 1 FROM orders WHERE id=$1 AND (seller_id=$2 OR $3)', [orderId, byUser.id, byUser.role === 'admin']);
  if (!own) throw new Error('Not your order');
  const o = await transition(orderId, ['shipped'], "status='delivered', delivered_at=now()", 'delivered');
  await notifyBuyer(orderId, 'buyer_delivered', `Order ${o.number} delivered`,
    `Order ${o.number} was marked delivered. Please confirm you received it, or open a dispute within ${DISPUTE_DAYS} days. If we hear nothing, payment is released to the seller.`);
}

/** Buyer confirms (or the dispute window closes): release escrow to the seller's balance. */
export async function completeOrder(orderId: string, reason: string, buyerId?: string) {
  const o = await tx(async c => {
    const { rows: [o] } = await c.query(
      `UPDATE orders SET status='completed', completed_at=now(),
              escrow = CASE WHEN escrow='held' THEN 'released' ELSE escrow END
        WHERE id=$1 AND status IN ('shipped','delivered') AND ($2::uuid IS NULL OR buyer_id=$2) RETURNING *`, [orderId, buyerId ?? null]);
    if (!o) throw new Error('This order cannot be confirmed right now.');
    // Held money: seller gets items + delivery - commission. COD: seller already holds cash, owes commission.
    const amount = o.escrow === 'released' ? o.items_cents + o.delivery_cents - o.commission_cents : -o.commission_cents;
    await c.query("INSERT INTO ledger(seller_id, order_id, kind, amount_cents) VALUES ($1,$2,'sale',$3)", [o.seller_id, o.id, amount]);
    await event(c, o.id, 'completed', reason);
    return o;
  });
  await notifySeller(orderId, 'seller_released', `Payment released for ${o.number}`,
    o.escrow === 'released'
      ? `${usd(o.items_cents + o.delivery_cents - o.commission_cents)} from order ${o.number} is now in your balance (after ${usd(o.commission_cents)} commission).`
      : `Order ${o.number} completed. Commission of ${usd(o.commission_cents)} was charged to your balance.`);
}

export async function openDispute(orderId: string, buyerId: string, reason: string, details: string) {
  const own = await one('SELECT 1 FROM orders WHERE id=$1 AND buyer_id=$2', [orderId, buyerId]);
  if (!own) throw new Error('Not your order');
  const o = await transition(orderId, ['paid', 'shipped', 'delivered'], "status='disputed'", 'disputed', reason);
  await q('INSERT INTO disputes(order_id, reason, details) VALUES ($1,$2,$3) ON CONFLICT (order_id) DO NOTHING', [orderId, reason, details]);
  await notifySeller(orderId, 'seller_dispute', `Dispute opened on ${o.number}`,
    `The buyer opened a dispute on order ${o.number}: ${reason}. Payment stays on hold until our team resolves it. Reply in the order chat with any evidence.`);
}

/** Admin decision on a dispute. refund => buyer gets money back; release => seller is paid. */
export async function resolveDispute(orderId: string, decision: 'refund' | 'release', note: string) {
  if (decision === 'release') {
    await q("UPDATE orders SET status='delivered' WHERE id=$1 AND status='disputed'", [orderId]);
    await completeOrder(orderId, 'Dispute resolved for seller: ' + note);
  } else {
    const o = await transition(orderId, ['disputed', 'paid'], "status='refunded', escrow = CASE WHEN escrow='held' THEN 'refunded' ELSE escrow END", 'refunded', note);
    await notifyBuyer(orderId, 'buyer_refund', `Refund for ${o.number}`,
      `We are refunding ${usd(o.items_cents + o.delivery_cents)} for order ${o.number} to your original payment method. ${note}`);
  }
  await q("UPDATE disputes SET status=$2, resolution=$3, resolved_at=now() WHERE order_id=$1",
    [orderId, decision === 'refund' ? 'refunded' : 'released', note]);
}

/** Cron: close the dispute window and release money. */
export async function autoRelease(): Promise<number> {
  const due = await q<{ id: string }>(
    `SELECT id FROM orders WHERE (status='delivered' AND delivered_at < now() - interval '${DISPUTE_DAYS} days')
        OR (status='shipped' AND shipped_at < now() - interval '${AUTO_COMPLETE_SHIPPED_DAYS} days')`);
  let n = 0;
  for (const d of due) { try { await completeOrder(d.id, 'Dispute window closed'); n++; } catch { /* raced */ } }
  // Cancel unpaid checkouts after 2 hours and return stock.
  const stale = await q<{ id: string }>("SELECT id FROM checkouts WHERE status='pending' AND created_at < now() - interval '2 hours'");
  for (const s of stale) await markCheckoutFailed(s.id, 'Payment not completed in time');
  return n;
}

export async function sellerBalance(sellerId: string): Promise<number> {
  const r = await one<{ b: number }>('SELECT coalesce(sum(amount_cents),0)::int b FROM ledger WHERE seller_id=$1', [sellerId]);
  return r?.b ?? 0;
}

export async function requestPayout(sellerId: string) {
  return tx(async c => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [sellerId]);
    const { rows: [{ b }] } = await c.query('SELECT coalesce(sum(amount_cents),0)::int b FROM ledger WHERE seller_id=$1', [sellerId]);
    if (b < 500) throw new Error('Minimum payout is $5.00.');
    const { rows: [s] } = await c.query('SELECT payout_method, payout_account FROM sellers WHERE user_id=$1', [sellerId]);
    if (!s.payout_account) throw new Error('Add your EcoCash number or bank account first.');
    const { rows: [p] } = await c.query(
      'INSERT INTO payouts(seller_id, amount_cents, method, account) VALUES ($1,$2,$3,$4) RETURNING id', [sellerId, b, s.payout_method, s.payout_account]);
    await c.query("INSERT INTO ledger(seller_id, payout_id, kind, amount_cents) VALUES ($1,$2,'payout',$3)", [sellerId, p.id, -b]);
    return b;
  });
}
