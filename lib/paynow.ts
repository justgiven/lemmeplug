/**
 * Paynow Zimbabwe integration (https://developers.paynow.co.zw).
 * - Web checkout (cards, InnBucks, anything Paynow offers): /interface/initiatetransaction -> redirect buyer to browserurl.
 * - Mobile express (EcoCash, OneMoney): /interface/remotetransaction -> USSD prompt on the buyer's phone.
 * - Paynow POSTs status to resulturl; we verify the hash, then re-poll pollurl before trusting it.
 * When PAYNOW_INTEGRATION_ID is empty the app uses its own sandbox page instead (see /pay/sandbox).
 */
import crypto from 'node:crypto';

const BASE = 'https://www.paynow.co.zw/interface';

export const paynowEnabled = () => !!(process.env.PAYNOW_INTEGRATION_ID && process.env.PAYNOW_INTEGRATION_KEY);

export function paynowHash(values: Record<string, string>, key: string): string {
  let s = '';
  for (const [k, v] of Object.entries(values)) if (k.toLowerCase() !== 'hash') s += v;
  return crypto.createHash('sha512').update(s + key, 'utf8').digest('hex').toUpperCase();
}

export function parseReply(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(body)) out[k.toLowerCase()] = v;
  return out;
}

/** Verify a message from Paynow. Field order must be preserved as received. */
export function verifyPaynow(body: string, key = process.env.PAYNOW_INTEGRATION_KEY || ''): boolean {
  const ordered: Record<string, string> = {};
  let hash = '';
  for (const [k, v] of new URLSearchParams(body)) {
    if (k.toLowerCase() === 'hash') hash = v; else ordered[k] = v;
  }
  return !!hash && paynowHash(ordered, key) === hash.toUpperCase();
}

export type InitResult = { ok: true; redirectUrl?: string; pollUrl: string; instructions?: string } | { ok: false; error: string };

export async function initiate(opts: {
  reference: string; amountCents: number; info: string; returnUrl: string; resultUrl: string;
  method?: 'ecocash' | 'onemoney'; phone?: string;
}): Promise<InitResult> {
  const id = process.env.PAYNOW_INTEGRATION_ID!, key = process.env.PAYNOW_INTEGRATION_KEY!;
  const fields: Record<string, string> = {
    id, reference: opts.reference, amount: (opts.amountCents / 100).toFixed(2), additionalinfo: opts.info,
    returnurl: opts.returnUrl, resulturl: opts.resultUrl, authemail: process.env.PAYNOW_AUTH_EMAIL || '', status: 'Message',
  };
  const remote = !!opts.method;
  if (remote) { fields.phone = opts.phone!; fields.method = opts.method!; }
  fields.hash = paynowHash(fields, key);
  const res = await fetch(`${BASE}/${remote ? 'remotetransaction' : 'initiatetransaction'}`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString(),
  });
  const text = await res.text();
  const r = parseReply(text);
  if ((r.status || '').toLowerCase() !== 'ok') return { ok: false, error: r.error || 'Paynow refused the payment' };
  if (!verifyPaynow(text, key)) return { ok: false, error: 'Paynow reply failed hash check' };
  return { ok: true, redirectUrl: r.browserurl, pollUrl: r.pollurl, instructions: r.instructions };
}

/** Ask Paynow for the latest status. Returns normalised status. */
export async function poll(pollUrl: string): Promise<{ status: 'paid' | 'failed' | 'pending'; paynowRef?: string; amount?: string; reference?: string }> {
  const res = await fetch(pollUrl, { method: 'POST' });
  const text = await res.text();
  if (!verifyPaynow(text)) return { status: 'pending' };
  const r = parseReply(text);
  return { status: normaliseStatus(r.status), paynowRef: r.paynowreference, amount: r.amount, reference: r.reference };
}

export function normaliseStatus(s = ''): 'paid' | 'failed' | 'pending' {
  const v = s.toLowerCase();
  if (['paid', 'awaiting delivery', 'delivered'].includes(v)) return 'paid';
  if (['cancelled', 'failed', 'disputed', 'refunded'].includes(v)) return 'failed';
  return 'pending';
}
