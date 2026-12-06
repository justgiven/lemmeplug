'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { q, one } from '@/lib/db';
import { normPhone } from '@/lib/phone';
import { createCheckout, markCheckoutPaid } from '@/lib/orders';
import { startPayment } from '@/lib/payments';
import type { FormState } from '../actions';

export async function placeOrder(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser('/checkout');
  const method = String(fd.get('method')) as any;
  if (!['ecocash', 'innbucks', 'onemoney', 'card', 'cod'].includes(method)) return { error: 'Choose how to pay.' };
  let ship: { name: string; phone: string; city: string; line1: string };
  const addrId = String(fd.get('address') || '');
  if (addrId && addrId !== 'new') {
    const a = await one<any>('SELECT * FROM addresses WHERE id=$1 AND user_id=$2', [addrId, u.id]);
    if (!a) return { error: 'Choose a delivery address.' };
    ship = { name: a.recipient, phone: a.phone, city: a.city, line1: a.line1 };
  } else {
    const phone = normPhone(String(fd.get('ship_phone') || ''));
    ship = { name: String(fd.get('ship_name') || '').trim(), phone: phone || '', city: String(fd.get('ship_city') || ''), line1: String(fd.get('ship_line1') || '').trim() };
    if (!ship.name || !phone || !ship.city) return { error: 'Fill in who receives the order, their phone and city.' };
    if (fd.get('save_address') === 'on')
      await q('INSERT INTO addresses(user_id,label,recipient,phone,city,line1) VALUES ($1,$2,$3,$4,$5,$6)', [u.id, 'Saved ' + ship.city, ship.name, ship.phone, ship.city, ship.line1]);
  }
  const delivery: Record<string, any> = {};
  for (const [k, v] of fd.entries()) {
    const m = k.match(/^del_(.+)$/);
    if (m) delivery[m[1]] = { method: String(v), pickupPointId: Number(fd.get('pp_' + m[1])) || null };
  }
  for (const d of Object.values(delivery)) {
    if (!['own', 'courier', 'pickup'].includes(d.method)) return { error: 'Choose delivery for each seller.' };
    if (d.method !== 'pickup' && !ship.line1) return { error: 'Add a street address for door delivery.' };
  }
  let payPhone: string | null = null;
  if (method === 'ecocash' || method === 'onemoney') {
    payPhone = normPhone(String(fd.get('pay_phone') || ''));
    if (!payPhone || !payPhone.startsWith('+263')) return { error: 'Enter the Zimbabwe mobile number that will pay.' };
  }
  let co;
  try { co = await createCheckout({ buyerId: u.id, method, payPhone, ship, delivery }); }
  catch (e: any) { return { error: e.message }; }
  revalidatePath('/', 'layout');
  if (method === 'cod') {
    await markCheckoutPaid(co.checkoutId);
    redirect(`/pay/${co.ref}`);
  }
  const r = await startPayment(co.checkoutId);
  if ('error' in r) return { error: `Payment could not start: ${r.error}. Your cart items are released; please try again.` };
  redirect(r.redirect);
}

export async function addAddress(fd: FormData) {
  const u = await requireUser('/account');
  const phone = normPhone(String(fd.get('phone') || ''));
  if (!phone) redirect('/account?err=phone');
  await q('INSERT INTO addresses(user_id,label,recipient,phone,city,line1,is_family) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [u.id, String(fd.get('label')), String(fd.get('recipient')), phone, String(fd.get('city')), String(fd.get('line1')), fd.get('is_family') === 'on']);
  revalidatePath('/account');
}
export async function removeAddress(fd: FormData) {
  const u = await requireUser('/account');
  await q('DELETE FROM addresses WHERE id=$1 AND user_id=$2', [String(fd.get('id')), u.id]);
  revalidatePath('/account');
}
