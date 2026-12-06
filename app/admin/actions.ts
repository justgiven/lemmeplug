'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import { resolveDispute } from '@/lib/orders';
import { sendBoth } from '@/lib/notify';

const back = () => revalidatePath('/admin', 'layout');

export async function setSellerStatus(fd: FormData) {
  await requireAdmin();
  const id = String(fd.get('id')), status = String(fd.get('status'));
  if (!['approved', 'rejected', 'suspended', 'pending'].includes(status)) return;
  const [s] = await q<any>(`UPDATE sellers s SET status=$2 FROM users u WHERE s.user_id=$1 AND u.id=s.user_id
                            RETURNING s.shop_name, u.phone, u.email, u.whatsapp_opt_in, u.email_opt_in`, [id, status]);
  if (s && status === 'approved')
    await sendBoth({ event: 'seller_approved', userId: id, phone: s.phone, email: s.email, waOptIn: s.whatsapp_opt_in, emailOptIn: s.email_opt_in,
      subject: 'Your LemmePlug shop is live', body: `Good news! ${s.shop_name} is approved and your listings are now live.\n\n${process.env.APP_URL || ''}/seller` });
  back();
}

export async function setListingFlag(fd: FormData) {
  await requireAdmin();
  const action = String(fd.get('action'));
  if (action === 'remove') await q("UPDATE listings SET status='removed' WHERE id=$1", [String(fd.get('id'))]);
  else await q('UPDATE listings SET flagged=$2 WHERE id=$1', [String(fd.get('id')), action === 'flag']);
  back();
}

export async function decideDispute(fd: FormData) {
  await requireAdmin();
  const decision = fd.get('decision') === 'release' ? 'release' : 'refund';
  await resolveDispute(String(fd.get('order')), decision, String(fd.get('note') || ''));
  back();
}

export async function markPayoutPaid(fd: FormData) {
  await requireAdmin();
  const id = String(fd.get('id'));
  if (fd.get('result') === 'failed') {
    // Put the money back on the seller's balance.
    const [p] = await q<any>("UPDATE payouts SET status='failed' WHERE id=$1 AND status='requested' RETURNING *", [id]);
    if (p) await q("INSERT INTO ledger(seller_id, payout_id, kind, amount_cents) VALUES ($1,$2,'adjustment',$3)", [p.seller_id, p.id, p.amount_cents]);
  } else {
    await q("UPDATE payouts SET status='paid', paid_at=now() WHERE id=$1 AND status='requested'", [id]);
  }
  back();
}

export async function saveSettings(fd: FormData) {
  await requireAdmin();
  const rate = Number(fd.get('zig_rate'));
  if (rate > 0) await q("INSERT INTO settings VALUES ('zig_rate',$1) ON CONFLICT (key) DO UPDATE SET value=$1", [String(rate)]);
  const dp = { own: Math.round(Number(fd.get('own')) * 100), courier: Math.round(Number(fd.get('courier')) * 100), pickup: Math.round(Number(fd.get('pickup')) * 100) };
  if (Object.values(dp).every(v => v >= 0)) await q("INSERT INTO settings VALUES ('delivery_prices',$1) ON CONFLICT (key) DO UPDATE SET value=$1", [JSON.stringify(dp)]);
  for (const [k, v] of fd.entries()) {
    const m = k.match(/^cat_(.+)$/);
    if (m && Number(v) >= 0 && Number(v) <= 50) await q('UPDATE categories SET commission_bps=$2 WHERE slug=$1', [m[1], Math.round(Number(v) * 100)]);
  }
  back();
}

export async function addPickupPoint(fd: FormData) {
  await requireAdmin();
  await q('INSERT INTO pickup_points(city, name, address) VALUES ($1,$2,$3)', [String(fd.get('city')), String(fd.get('name')), String(fd.get('address'))]);
  back();
}
