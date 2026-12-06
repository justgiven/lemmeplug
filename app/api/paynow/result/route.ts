// Paynow server-to-server status update. We verify the hash, then re-poll Paynow before trusting it.
import { one } from '@/lib/db';
import { verifyPaynow, parseReply } from '@/lib/paynow';
import { refreshPayment } from '@/lib/payments';

export async function POST(req: Request) {
  const body = await req.text();
  if (!verifyPaynow(body)) return new Response('bad hash', { status: 400 });
  const r = parseReply(body);
  const c = await one<any>('SELECT ref, poll_url FROM checkouts WHERE ref=$1', [r.reference]);
  if (!c) return new Response('unknown reference', { status: 404 });
  if (!c.poll_url && r.pollurl) await one('UPDATE checkouts SET poll_url=$2 WHERE ref=$1', [c.ref, r.pollurl]);
  await refreshPayment(c.ref);
  return new Response('ok');
}
