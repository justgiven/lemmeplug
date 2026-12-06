'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { q, one } from '@/lib/db';
import { completeOrder, openDispute } from '@/lib/orders';

export async function confirmDelivery(fd: FormData) {
  const u = await requireUser('/orders');
  const id = String(fd.get('order'));
  await completeOrder(id, 'Buyer confirmed delivery', u.id);
  revalidatePath(`/orders/${id}`);
}

export async function dispute(fd: FormData) {
  const u = await requireUser('/orders');
  const id = String(fd.get('order'));
  await openDispute(id, u.id, String(fd.get('reason') || 'Other'), String(fd.get('details') || '').slice(0, 2000));
  revalidatePath(`/orders/${id}`);
}

export async function review(fd: FormData) {
  const u = await requireUser('/orders');
  const id = String(fd.get('order'));
  const o = await one<any>("SELECT seller_id FROM orders WHERE id=$1 AND buyer_id=$2 AND status='completed'", [id, u.id]);
  const rating = Number(fd.get('rating'));
  if (o && rating >= 1 && rating <= 5)
    await q('INSERT INTO reviews(order_id, seller_id, buyer_id, rating, body) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (order_id) DO NOTHING',
      [id, o.seller_id, u.id, rating, String(fd.get('body') || '').slice(0, 1000)]);
  revalidatePath(`/orders/${id}`);
}

const PHONE_RE = /(\+?\d[\d\s\-]{7,}\d)/g;
export async function sendMessage(fd: FormData) {
  const u = await requireUser('/messages');
  const buyer = String(fd.get('buyer')), seller = String(fd.get('seller'));
  if (u.id !== buyer && u.id !== seller) return;
  let body = String(fd.get('body') || '').trim().slice(0, 2000);
  if (!body) return;
  // Keep contact details private until there is an order between these two (anti-scam rule from the brief).
  const hasOrder = await one("SELECT 1 FROM orders WHERE buyer_id=$1 AND seller_id=$2 AND status NOT IN ('awaiting_payment','cancelled')", [buyer, seller]);
  if (!hasOrder) body = body.replace(PHONE_RE, '[number hidden until you order]');
  await q('INSERT INTO messages(listing_id, order_id, buyer_id, seller_id, sender_id, body) VALUES ($1,$2,$3,$4,$5,$6)',
    [fd.get('listing') || null, fd.get('order') || null, buyer, seller, u.id, body]);
  const back = String(fd.get('back') || `/messages/t/${buyer}/${seller}`);
  revalidatePath(back);
  if (fd.get('redirect')) redirect(back);
}
