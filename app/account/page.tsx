import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { q, one } from '@/lib/db';
import { logout, deleteAccount } from '../actions';
import { ProfileForm } from './ProfileForm';
import { addAddress, removeAddress } from '../checkout/actions';
import { CITIES } from '@/lib/catalog';

export default async function Account({ searchParams }: { searchParams: Promise<{ welcome?: string; next?: string; err?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser('/account');
  const addrs = await q<any>('SELECT * FROM addresses WHERE user_id=$1 ORDER BY label', [u.id]);
  const seller = await one<any>('SELECT status FROM sellers WHERE user_id=$1', [u.id]);
  return (
    <>
      <h1>{sp.welcome ? 'Welcome to LemmePlug' : 'Your account'}</h1>
      {sp.welcome && <p className="sub">Tell us your name so sellers know who they are delivering to.</p>}
      {sp.err === 'open-orders' && <div className="err">Finish or cancel your open orders before deleting your account.</div>}
      <p className="mute">Signed in as {u.phone}</p>
      <ProfileForm u={u} next={sp.welcome ? sp.next : undefined} />

      <h2>Saved addresses</h2>
      {addrs.map(a => (
        <div className="line" key={a.id}>
          <div className="grow"><b>{a.label}</b>{a.is_family ? ' (family)' : ''}<br /><span className="mute">{a.recipient}, {a.line1}, {a.city} · {a.phone}</span></div>
          <form action={removeAddress}><input type="hidden" name="id" value={a.id} /><button className="btn ghost sm">Remove</button></form>
        </div>
      ))}
      <details className="box"><summary>Add an address</summary>
        <form action={addAddress} className="stack" style={{ marginTop: 10 }}>
          <label>Label<input name="label" placeholder="Home, Work, Mum's house" required /></label>
          <label>Recipient name<input name="recipient" required /></label>
          <label>Recipient phone<input name="phone" type="tel" required /></label>
          <label>City<select name="city">{CITIES.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Street address and suburb<input name="line1" required /></label>
          <label className="inline"><input type="checkbox" name="is_family" /> This is family I send to from abroad</label>
          <button className="btn">Save address</button>
        </form>
      </details>

      <h2>More</h2>
      <div className="row">
        <Link className="btn ghost" href="/orders">My orders</Link>
        <Link className="btn ghost" href="/messages">Messages</Link>
        <Link className="btn ghost" href={seller ? '/seller' : '/sell'}>{seller ? 'Seller dashboard' : 'Start selling'}</Link>
        <Link className="btn ghost" href="/help">Help, terms & privacy</Link>
      </div>
      <form action={logout} style={{ marginTop: 16 }}><button className="btn ghost">Sign out</button></form>
      <details style={{ marginTop: 24 }}><summary className="mute">Delete my account</summary>
        <form action={deleteAccount}><p className="mute">Removes your name, phone, email, addresses and listings. Order records are kept for tax law.</p><button className="btn red sm">Delete my account</button></form>
      </details>
    </>
  );
}
