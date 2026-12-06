import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { usd } from '@/lib/money';
import { refreshPayment } from '@/lib/payments';
import { Poller } from './Poller';
import { sandboxPay } from './actions';

const PAY: Record<string, string> = { ecocash: 'EcoCash', innbucks: 'InnBucks', onemoney: 'OneMoney', card: 'card', cod: 'pay on delivery' };

export default async function Pay({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const u = await requireUser(`/pay/${ref}`);
  await refreshPayment(ref).catch(() => null);
  const c = await one<any>('SELECT * FROM checkouts WHERE ref=$1 AND buyer_id=$2', [ref, u.id]);
  if (!c) notFound();
  const orders = await q<any>('SELECT o.id, o.number, o.items_cents+o.delivery_cents total, s.shop_name FROM orders o JOIN sellers s ON s.user_id=o.seller_id WHERE checkout_id=$1', [c.id]);
  const sent = await q<any>("SELECT DISTINCT channel FROM notifications WHERE user_id=$1 AND order_id = ANY($2) AND status='sent'", [u.id, orders.map(o => o.id)]);

  if (c.status === 'paid' || c.status === 'cod') return (
    <>
      <h1>{c.status === 'paid' ? '✅ Payment received' : '✅ Order placed'}</h1>
      <p className="sub">{c.status === 'paid' ? `${usd(c.total_cents)} paid by ${PAY[c.method]}. Your money is held safely until you confirm delivery.` : `Pay ${usd(c.total_cents)} when your order arrives.`}</p>
      {sent.length > 0 && <div className="ok">Receipt sent by {sent.sort((a, b) => (b.channel === 'whatsapp' ? 1 : 0) - (a.channel === 'whatsapp' ? 1 : 0)).map(s => s.channel === 'whatsapp' ? 'WhatsApp' : s.channel === 'email' ? 'email' : 'SMS').join(' and ')}. The seller{orders.length > 1 ? 's have' : ' has'} been told to ship.</div>}
      {orders.map(o => <div key={o.id} className="line"><div className="grow"><b>{o.number}</b> · {o.shop_name}</div><b>{usd(o.total)}</b><Link className="btn sm" href={`/orders/${o.id}`}>Track</Link></div>)}
      <Link className="btn ghost" href="/" style={{ marginTop: 16 }}>Keep shopping</Link>
    </>
  );
  if (c.status === 'failed' || c.status === 'cancelled') return (
    <>
      <h1>Payment did not go through</h1>
      <p className="sub">Nothing was charged. The items went back to stock; add them to your cart again to retry.</p>
      <Link className="btn" href="/cart">Back to cart</Link>
    </>
  );
  const mobile = c.method === 'ecocash' || c.method === 'onemoney';
  return (
    <>
      <h1>Waiting for payment</h1>
      <p className="sub">{mobile ? `Check your phone (${c.pay_phone}) and enter your ${PAY[c.method]} PIN to approve ${usd(c.total_cents)}.` : `Complete the ${usd(c.total_cents)} payment on the Paynow page.`}</p>
      {c.redirect_url && !mobile && <a className="btn" href={c.redirect_url}>Open Paynow</a>}
      <Poller refId={ref} />
      {c.provider === 'sandbox' && process.env.DEV_MODE === 'true' && (
        <div className="box">
          <b>Sandbox payment</b> <span className="mute">(no Paynow keys configured)</span>
          <p className="mute">Pretend to be {PAY[c.method]}: approve or decline this {usd(c.total_cents)} payment.</p>
          <form action={sandboxPay} className="row">
            <input type="hidden" name="ref" value={ref} />
            <button className="btn" name="outcome" value="paid">Approve payment</button>
            <button className="btn ghost" name="outcome" value="failed">Decline</button>
          </form>
        </div>
      )}
    </>
  );
}
