'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser, requireSeller, currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { markShipped, markDelivered, requestPayout } from '@/lib/orders';
import type { FormState } from '../actions';

export async function becomeSeller(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser('/sell');
  const shop = String(fd.get('shop_name') || '').trim(), idn = String(fd.get('id_number') || '').trim();
  const kind = fd.get('kind') === 'company' ? 'company' : 'individual';
  if (shop.length < 3) return { error: 'Shop name is too short.' };
  if (idn.length < 5) return { error: kind === 'company' ? 'Enter your company registration number.' : 'Enter your national ID number.' };
  await q(`INSERT INTO sellers(user_id, shop_name, kind, id_number, city, payout_method, payout_account) VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (user_id) DO NOTHING`,
    [u.id, shop, kind, idn, String(fd.get('city')), fd.get('payout_method') === 'bank' ? 'bank' : 'ecocash', String(fd.get('payout_account') || '')]);
  if (u.role === 'buyer') await q("UPDATE users SET role='seller' WHERE id=$1", [u.id]);
  redirect('/seller');
}

function parseVariants(s: string) {
  // "Size: S, M, L; Colour: Red, Blue" -> [{name:'Size', options:[...]}, ...]
  return s.split(';').map(p => p.split(':')).filter(p => p.length === 2)
    .map(([n, o]) => ({ name: n.trim(), options: o.split(',').map(x => x.trim()).filter(Boolean) })).filter(v => v.name && v.options.length);
}

export async function saveListing(_: FormState, fd: FormData): Promise<FormState> {
  const { user } = await requireSeller();
  const id = String(fd.get('id') || '');
  const price = Math.round(Number(fd.get('price')) * 100);
  const was = Math.round(Number(fd.get('was') || 0) * 100) || null;
  const stock = Math.max(0, Math.floor(Number(fd.get('stock')) || 0));
  const title = String(fd.get('title') || '').trim();
  const images = String(fd.get('images') || '').split('\n').map(s => s.trim()).filter(s => /^\/(api\/img|demo)\//.test(s)).slice(0, 8);
  if (title.length < 3) return { error: 'Add a clear title.' };
  if (!(price > 0)) return { error: 'Add a price in US dollars.' };
  if (!images.length) return { error: 'Add at least one photo.' };
  const vals = [title, String(fd.get('description') || ''), price, was, stock, String(fd.get('condition')), String(fd.get('category')),
    String(fd.get('city')), images, JSON.stringify(parseVariants(String(fd.get('variants') || ''))), fd.get('paused') === 'on' ? 'paused' : 'active'];
  if (id) {
    const r = await q(`UPDATE listings SET title=$3, description=$4, price_cents=$5, was_cents=$6, stock=$7, condition=$8, category=$9, city=$10, images=$11, variants=$12, status=$13
                        WHERE id=$1 AND seller_id=$2 AND status<>'removed' RETURNING id`, [id, user.id, ...vals]);
    if (!r.length) return { error: 'Listing not found' };
  } else {
    await q(`INSERT INTO listings(seller_id, title, description, price_cents, was_cents, stock, condition, category, city, images, variants, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [user.id, ...vals]);
  }
  revalidatePath('/seller');
  redirect('/seller');
}

export async function shipOrder(fd: FormData) {
  const { user } = await requireSeller();
  const id = String(fd.get('order'));
  await markShipped(id, user.id, String(fd.get('tracking') || '').trim());
  revalidatePath(`/seller/orders/${id}`);
}

export async function deliveredOrder(fd: FormData) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const id = String(fd.get('order'));
  await markDelivered(id, user);
  revalidatePath(`/seller/orders/${id}`);
}

export async function saveSellerSettings(_: FormState, fd: FormData): Promise<FormState> {
  const { user } = await requireSeller();
  const own = fd.get('own') === 'on', courier = fd.get('courier') === 'on', pickup = fd.get('pickup') === 'on';
  if (!own && !courier && !pickup) return { error: 'Offer at least one delivery method.' };
  await q(`UPDATE sellers SET shop_name=$2, offers_own_delivery=$3, offers_courier=$4, offers_pickup=$5, payout_method=$6, payout_account=$7 WHERE user_id=$1`,
    [user.id, String(fd.get('shop_name')), own, courier, pickup, fd.get('payout_method') === 'bank' ? 'bank' : 'ecocash', String(fd.get('payout_account') || '')]);
  return { ok: 'Saved.' };
}

export async function askPayout(_: FormState): Promise<FormState> {
  const { user, seller } = await requireSeller();
  if (seller.status !== 'approved') return { error: 'Your shop must be approved first.' };
  try {
    const amt = await requestPayout(user.id);
    revalidatePath('/seller/payouts');
    return { ok: `Payout of $${(amt / 100).toFixed(2)} requested. We send it within 1 working day.` };
  } catch (e: any) { return { error: e.message }; }
}
