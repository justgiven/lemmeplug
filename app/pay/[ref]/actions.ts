'use server';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { one } from '@/lib/db';
import { markCheckoutPaid, markCheckoutFailed } from '@/lib/orders';

export async function sandboxPay(fd: FormData) {
  const ref = String(fd.get('ref'));
  const u = await requireUser(`/pay/${ref}`);
  if (process.env.DEV_MODE !== 'true') throw new Error('Sandbox disabled');
  const c = await one<any>("SELECT id FROM checkouts WHERE ref=$1 AND buyer_id=$2 AND provider='sandbox' AND status='pending'", [ref, u.id]);
  if (c) {
    if (fd.get('outcome') === 'paid') await markCheckoutPaid(c.id, 'SANDBOX-' + Date.now());
    else await markCheckoutFailed(c.id, 'Declined in sandbox');
  }
  redirect(`/pay/${ref}`);
}
