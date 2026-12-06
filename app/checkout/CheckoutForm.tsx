'use client';
import { useActionState, useState } from 'react';
import { placeOrder } from './actions';
import type { FormState } from '../actions';

const usd = (c: number) => '$' + (c / 100).toFixed(2);
const LABEL: Record<string, string> = { courier: 'Courier to the door', pickup: 'Pickup point', own: 'Seller delivers' };
const PAY = [
  ['ecocash', 'EcoCash', 'Approve the prompt on your phone'],
  ['innbucks', 'InnBucks', 'Pay with the InnBucks app or code'],
  ['onemoney', 'OneMoney', 'Approve the prompt on your phone'],
  ['card', 'Visa / Mastercard / ZimSwitch', 'Local and international cards (diaspora)'],
  ['cod', 'Pay on delivery', 'Cash or mobile money when it arrives'],
] as const;

export function CheckoutForm(p: {
  sellers: any[]; addresses: any[]; points: any[]; prices: Record<string, number>; rate: number;
  cities: string[]; codCities: string[]; codLimit: number; buyerName: string; buyerPhone: string;
}) {
  const [state, act, pending] = useActionState<FormState, FormData>(placeOrder, null);
  const [del, setDel] = useState<Record<string, string>>(Object.fromEntries(p.sellers.map(s => [s.id, s.methods[0]])));
  const [addr, setAddr] = useState<string>(p.addresses[0]?.id || 'new');
  const [city, setCity] = useState<string>(p.addresses[0]?.city || 'Harare');
  const [method, setMethod] = useState<string>('ecocash');
  const total = p.sellers.reduce((a, s) => a + s.subtotal + p.prices[del[s.id]], 0);
  const shipCity = addr === 'new' ? city : p.addresses.find(a => a.id === addr)?.city;
  const codOk = p.codCities.includes(shipCity) && total <= p.codLimit;

  return (
    <form action={act}>
      <h2>1. Deliver to</h2>
      {p.addresses.map(a => (
        <label key={a.id} className="inline box" style={{ margin: '6px 0' }}>
          <input type="radio" name="address" value={a.id} checked={addr === a.id} onChange={() => setAddr(a.id)} />
          <span><b>{a.label}</b>{a.is_family ? ' · family' : ''}<br /><span className="mute">{a.recipient}, {a.line1}, {a.city}</span></span>
        </label>
      ))}
      <label className="inline box" style={{ margin: '6px 0' }}>
        <input type="radio" name="address" value="new" checked={addr === 'new'} onChange={() => setAddr('new')} /> New address (or send to family)
      </label>
      {addr === 'new' && (
        <div className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 520 }}>
          <label>Who receives it<input name="ship_name" defaultValue={p.buyerName} required /></label>
          <label>Their phone<input name="ship_phone" type="tel" defaultValue={p.buyerPhone} required /></label>
          <label>City<select name="ship_city" value={city} onChange={e => setCity(e.target.value)}>{p.cities.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Street address and suburb<input name="ship_line1" placeholder="12 Main St, Avondale" /></label>
          <label className="inline"><input type="checkbox" name="save_address" defaultChecked /> Save this address</label>
        </div>
      )}

      <h2>2. Delivery</h2>
      {p.sellers.map(s => (
        <div key={s.id} className="box">
          <b>{s.shop}</b> <span className="mute">ships from {s.city}</span>
          {s.items.map((i: any, k: number) => <div key={k} className="spread mute"><span>{i.qty} × {i.title}</span><span>{usd(i.cents)}</span></div>)}
          {s.methods.map((m: string) => (
            <label key={m} className="inline"><input type="radio" name={`del_${s.id}`} value={m} checked={del[s.id] === m} onChange={() => setDel({ ...del, [s.id]: m })} />
              {LABEL[m]} · {usd(p.prices[m])}</label>
          ))}
          {del[s.id] === 'pickup' && (
            <label>Pickup point
              <select name={`pp_${s.id}`} required>{p.points.map(pt => <option key={pt.id} value={pt.id}>{pt.city}: {pt.name}, {pt.address}</option>)}</select>
            </label>
          )}
        </div>
      ))}

      <h2>3. Pay</h2>
      {PAY.map(([v, l, d]) => {
        const off = v === 'cod' && !codOk;
        return (
          <label key={v} className="inline box" style={{ margin: '6px 0', opacity: off ? 0.5 : 1 }}>
            <input type="radio" name="method" value={v} checked={method === v} disabled={off} onChange={() => setMethod(v)} />
            <span><b>{l}</b><br /><span className="mute">{off ? `Only in ${p.codCities.join(' and ')}, up to ${usd(p.codLimit)}` : d}</span></span>
          </label>
        );
      })}
      {(method === 'ecocash' || method === 'onemoney') && (
        <label style={{ maxWidth: 520 }}>{method === 'ecocash' ? 'EcoCash' : 'OneMoney'} number that will pay<input name="pay_phone" type="tel" defaultValue={p.buyerPhone.startsWith('+263') ? '0' + p.buyerPhone.slice(4) : ''} placeholder="0771 234 567" required /></label>
      )}

      <div className="box">
        <div className="spread"><span>Total</span><span className="price" style={{ fontSize: 24 }}>{usd(total)}</span></div>
        <div className="zig" style={{ textAlign: 'right' }}>≈ ZiG {Math.round(total / 100 * p.rate).toLocaleString('en-US')}</div>
        <p className="mute" style={{ fontSize: 13 }}>{method === 'cod' ? 'You pay the courier or seller when your order arrives.' : 'Your money is held by LemmePlug and only released to sellers after you confirm delivery.'}</p>
      </div>
      {state?.error && <div className="err">{state.error}</div>}
      <button className="btn full y" disabled={pending}>{pending ? 'Placing order…' : method === 'cod' ? 'Place order' : `Pay ${usd(total)}`}</button>
    </form>
  );
}
