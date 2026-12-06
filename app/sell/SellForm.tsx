'use client';
import { useActionState } from 'react';
import { becomeSeller } from '../seller/actions';
import type { FormState } from '../actions';

export function SellForm({ cities }: { cities: string[] }) {
  const [s, act, pending] = useActionState<FormState, FormData>(becomeSeller, null);
  return (
    <form action={act} className="stack">
      <label>Shop name<input name="shop_name" required maxLength={60} /></label>
      <label>I am selling as
        <select name="kind"><option value="individual">An individual</option><option value="company">A registered business</option></select>
      </label>
      <label>National ID or company registration number<input name="id_number" required placeholder="63-123456A78" /></label>
      <label>City you ship from<select name="city">{cities.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>Get paid by<select name="payout_method"><option value="ecocash">EcoCash</option><option value="bank">Bank transfer</option></select></label>
      <label>EcoCash number or bank account<input name="payout_account" required /></label>
      <p className="mute">We check your ID before your listings go live, usually within 1 working day.</p>
      {s?.error && <div className="err">{s.error}</div>}
      <button className="btn" disabled={pending}>Apply to sell</button>
    </form>
  );
}
