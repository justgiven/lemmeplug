import { one, q } from './db';
import { paynowEnabled, initiate, poll } from './paynow';
import { markCheckoutPaid, markCheckoutFailed } from './orders';
import { localZw } from './phone';

/** Start payment for a pending checkout. Returns where to send the buyer. */
export async function startPayment(checkoutId: string): Promise<{ redirect: string } | { error: string }> {
  const c = await one<any>('SELECT * FROM checkouts WHERE id=$1', [checkoutId]);
  if (!c) return { error: 'Checkout not found' };
  const app = process.env.APP_URL || 'http://localhost:3000';
  if (!paynowEnabled()) return { redirect: `/pay/${c.ref}` }; // built-in sandbox
  const mobile = c.method === 'ecocash' || c.method === 'onemoney';
  const r = await initiate({
    reference: c.ref, amountCents: c.total_cents, info: `LemmePlug order ${c.ref}`,
    returnUrl: `${app}/pay/${c.ref}`, resultUrl: `${app}/api/paynow/result`,
    ...(mobile ? { method: c.method, phone: localZw(c.pay_phone) } : {}),
  });
  if (!r.ok) {
    await markCheckoutFailed(c.id, r.error);
    return { error: r.error };
  }
  await q('UPDATE checkouts SET poll_url=$2, redirect_url=$3 WHERE id=$1', [c.id, r.pollUrl, r.redirectUrl || null]);
  return { redirect: mobile || !r.redirectUrl ? `/pay/${c.ref}` : r.redirectUrl };
}

/** Check a checkout's payment with the provider and apply the result. */
export async function refreshPayment(ref: string): Promise<string> {
  const c = await one<any>('SELECT * FROM checkouts WHERE ref=$1', [ref]);
  if (!c) return 'missing';
  if (c.status !== 'pending' || c.provider !== 'paynow' || !c.poll_url) return c.status;
  const r = await poll(c.poll_url);
  if (r.status === 'paid') {
    if (r.amount && Math.round(Number(r.amount) * 100) !== c.total_cents) {
      console.error('Paynow amount mismatch', ref, r.amount, c.total_cents);
      return 'pending'; // flagged for admin; do not release
    }
    await markCheckoutPaid(c.id, r.paynowRef);
    return 'paid';
  }
  if (r.status === 'failed') { await markCheckoutFailed(c.id, 'Payment cancelled or failed'); return 'failed'; }
  return 'pending';
}
