import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { one } from '@/lib/db';
import { CITIES } from '@/lib/catalog';
import { SellForm } from './SellForm';

export default async function Sell() {
  const u = await currentUser();
  if (u && (await one('SELECT 1 FROM sellers WHERE user_id=$1', [u.id]))) redirect('/seller');
  return (
    <>
      <h1>Sell on LemmePlug</h1>
      <p className="sub">Reach buyers across Zimbabwe and the diaspora. You keep your stock and ship from home or shop; we handle payments, buyer trust and delivery options.</p>
      <div className="box">
        <b>How you get paid</b>
        <p className="mute" style={{ margin: '4px 0 0' }}>The buyer pays LemmePlug. We tell you on WhatsApp and email to ship. When the buyer confirms delivery (or {3} days pass with no complaint), the money minus our commission goes to your balance, and you withdraw to EcoCash or your bank.</p>
      </div>
      {u ? <SellForm cities={CITIES} /> : <a className="btn" href="/login?next=/sell">Sign in to start selling</a>}
    </>
  );
}
