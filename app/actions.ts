'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { createOtp, verifyOtp, startSession, endSession, currentUser, requireUser } from '@/lib/auth';
import { q, one } from '@/lib/db';
import { normPhone } from '@/lib/phone';
import { send } from '@/lib/notify';

export type FormState = { error?: string; ok?: string; step?: 'code'; phone?: string; devCode?: string } | null;

export async function requestCode(_: FormState, fd: FormData): Promise<FormState> {
  const phone = normPhone(String(fd.get('phone') || ''));
  if (!phone) return { error: 'Enter a valid phone number, for example 0771 234 567.' };
  try {
    const code = await createOtp(phone);
    const body = `Your LemmePlug code is ${code}. It expires in 10 minutes. Never share it.`;
    // WhatsApp first, SMS fallback. Code is redacted from the message log after sending.
    const ok = await send({ event: 'otp', channel: 'whatsapp', to: phone, body });
    if (!ok) await send({ event: 'otp', channel: 'sms', to: phone, body });
    await q("UPDATE notifications SET body='[login code redacted]' WHERE event='otp' AND to_addr=$1 AND created_at > now() - interval '1 minute'", [phone]);
    return { step: 'code', phone, devCode: process.env.DEV_MODE === 'true' ? code : undefined };
  } catch (e: any) {
    return { error: e.message };
  }
}

export async function verifyCode(_: FormState, fd: FormData): Promise<FormState> {
  const phone = normPhone(String(fd.get('phone') || ''));
  const code = String(fd.get('code') || '');
  const next = String(fd.get('next') || '/');
  if (!phone || !(await verifyOtp(phone, code))) return { step: 'code', phone: phone || '', error: 'That code is wrong or expired.' };
  let user = await one<{ id: string; name: string }>('SELECT id, name FROM users WHERE phone=$1', [phone]);
  if (!user) {
    const admins = (process.env.ADMIN_PHONES || '').split(',').map(s => normPhone(s.trim())).filter(Boolean);
    user = await one('INSERT INTO users(phone, role) VALUES ($1,$2) RETURNING id, name', [phone, admins.includes(phone) ? 'admin' : 'buyer']);
  }
  await startSession(user!.id);
  redirect(user!.name ? (next.startsWith('/') ? next : '/') : '/account?welcome=1&next=' + encodeURIComponent(next));
}

export async function logout() {
  await endSession();
  redirect('/');
}

export async function saveProfile(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser('/account');
  const email = String(fd.get('email') || '').trim().toLowerCase() || null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'That email looks wrong.' };
  const theme = ['light', 'dark', 'system'].includes(String(fd.get('theme'))) ? String(fd.get('theme')) : 'light';
  try {
    await q(`UPDATE users SET name=$2, email=$3, theme=$4, low_data=$5, whatsapp_opt_in=$6, email_opt_in=$7 WHERE id=$1`,
      [u.id, String(fd.get('name') || '').trim().slice(0, 80), email, theme, fd.get('low_data') === 'on', fd.get('wa') === 'on', fd.get('em') === 'on']);
  } catch (e: any) {
    if (e.code === '23505') return { error: 'That email is already used by another account.' };
    throw e;
  }
  (await cookies()).set('theme', theme, { path: '/', maxAge: 31536000 });
  revalidatePath('/', 'layout');
  const next = String(fd.get('next') || '');
  if (next.startsWith('/')) redirect(next);
  return { ok: 'Saved.' };
}

export async function setTheme(theme: string) {
  if (!['light', 'dark', 'system'].includes(theme)) return;
  (await cookies()).set('theme', theme, { path: '/', maxAge: 31536000 });
  const u = await currentUser();
  if (u) await q('UPDATE users SET theme=$2 WHERE id=$1', [u.id, theme]);
  revalidatePath('/', 'layout');
}

export async function deleteAccount() {
  const u = await requireUser('/account');
  const open = await one("SELECT 1 FROM orders WHERE (buyer_id=$1 OR seller_id=$1) AND status IN ('paid','shipped','delivered','disputed')", [u.id]);
  if (open) redirect('/account?err=open-orders');
  // Keep order history for tax and dispute records; strip personal data.
  await q("UPDATE users SET phone=NULL, email=NULL, name='Deleted user', whatsapp_opt_in=false, email_opt_in=false WHERE id=$1", [u.id]);
  await q("UPDATE listings SET status='removed' WHERE seller_id=$1", [u.id]);
  await q('DELETE FROM addresses WHERE user_id=$1', [u.id]);
  await endSession();
  redirect('/');
}

// ---------- cart & wishlist ----------
export async function addToCart(fd: FormData) {
  const id = String(fd.get('listing'));
  const u = await requireUser(`/p/${id}`);
  const qty = Math.max(1, Math.min(99, Number(fd.get('qty')) || 1));
  await q(`INSERT INTO cart_items(user_id, listing_id, qty) VALUES ($1,$2,$3)
           ON CONFLICT (user_id, listing_id) DO UPDATE SET qty = LEAST(cart_items.qty + EXCLUDED.qty, 99)`, [u.id, id, qty]);
  revalidatePath('/', 'layout');
  if (fd.get('buy') === '1') redirect('/checkout');
  redirect('/cart');
}

export async function setCartQty(fd: FormData) {
  const u = await requireUser('/cart');
  const id = String(fd.get('listing'));
  const qty = Number(fd.get('qty'));
  if (qty <= 0) await q('DELETE FROM cart_items WHERE user_id=$1 AND listing_id=$2', [u.id, id]);
  else await q('UPDATE cart_items SET qty=$3 WHERE user_id=$1 AND listing_id=$2', [u.id, id, Math.min(99, qty)]);
  revalidatePath('/', 'layout');
}

export async function toggleSave(fd: FormData) {
  const id = String(fd.get('listing'));
  const u = await requireUser(`/p/${id}`);
  const del = await q('DELETE FROM wishlist WHERE user_id=$1 AND listing_id=$2 RETURNING 1', [u.id, id]);
  if (!del.length) await q('INSERT INTO wishlist VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.id, id]);
  revalidatePath(`/p/${id}`);
  revalidatePath('/saved');
}
