// Run every 10 minutes (e.g. a cron job or uptime monitor):
//   curl -H "x-cron-secret: $CRON_SECRET" https://your-domain/api/cron
// Releases escrow after the dispute window, cancels abandoned payments, retries failed messages.
import { NextResponse } from 'next/server';
import { autoRelease } from '@/lib/orders';
import { retryFailed } from '@/lib/notify';

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('x-cron-secret') !== process.env.CRON_SECRET)
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const released = await autoRelease();
  const resent = await retryFailed();
  return NextResponse.json({ released, resent });
}
