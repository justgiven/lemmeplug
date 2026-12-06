'use client';
import { useActionState } from 'react';
import { saveSellerSettings } from '../actions';
import type { FormState } from '../../actions';

export function SettingsForm({ s }: { s: any }) {
  const [st, act, pending] = useActionState<FormState, FormData>(saveSellerSettings, null);
  return (
    <form action={act} className="stack">
      <label>Shop name<input name="shop_name" defaultValue={s.shop_name} required /></label>
      <b>Delivery methods you offer</b>
      <label className="inline"><input type="checkbox" name="courier" defaultChecked={s.offers_courier} /> Courier or bus parcel to the buyer&apos;s door</label>
      <label className="inline"><input type="checkbox" name="pickup" defaultChecked={s.offers_pickup} /> Drop at a LemmePlug pickup point</label>
      <label className="inline"><input type="checkbox" name="own" defaultChecked={s.offers_own_delivery} /> I deliver myself (in my city)</label>
      <label>Get paid by<select name="payout_method" defaultValue={s.payout_method}><option value="ecocash">EcoCash</option><option value="bank">Bank transfer</option></select></label>
      <label>EcoCash number or bank account<input name="payout_account" defaultValue={s.payout_account} /></label>
      {st?.error && <div className="err">{st.error}</div>}
      {st?.ok && <div className="ok">{st.ok}</div>}
      <button className="btn" disabled={pending}>Save</button>
    </form>
  );
}
