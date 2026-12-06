import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSeller } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { usd } from '@/lib/money';
import { Status } from '@/components/Status';
import { Chat } from '@/components/Chat';
import { PrintButton } from '@/components/PrintButton';
import { shipOrder, deliveredOrder } from '../../actions';

export default async function SellerOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await requireSeller();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const o = await one<any>(
    `SELECT o.*, c.method, pp.name pp_name, pp.address pp_address, b.name buyer_name
       FROM orders o JOIN checkouts c ON c.id=o.checkout_id JOIN users b ON b.id=o.buyer_id
       LEFT JOIN pickup_points pp ON pp.id=o.pickup_point_id WHERE o.id=$1 AND o.seller_id=$2`, [id, user.id]);
  if (!o || o.status === 'awaiting_payment') notFound();
  const items = await q<any>('SELECT * FROM order_items WHERE order_id=$1', [id]);
  const payout = o.items_cents + o.delivery_cents - o.commission_cents;
  return (
    <>
      <Link href="/seller">← Dashboard</Link>
      <h1>Order {o.number}</h1>
      <p><Status s={o.status} /> <Status s={o.escrow} /></p>
      {o.status === 'paid' && <div className="deal"><b>{o.escrow === 'cod' ? 'Pay on delivery: collect ' + usd(o.items_cents + o.delivery_cents) : 'Paid. Please ship now.'}</b>Ship by {new Date(o.ship_by).toLocaleString('en-GB', { timeZone: 'Africa/Harare' })}</div>}
      <div className="box" id="label">
        <b>Shipping label</b>
        <p style={{ fontSize: 18, margin: '6px 0' }}>
          <b>{o.number}</b><br />
          {o.delivery_method === 'pickup' ? <>PICKUP POINT: {o.pp_name}, {o.pp_address}<br />For: {o.ship_name}, {o.ship_phone}</>
            : <>{o.ship_name}<br />{o.ship_line1}<br />{o.ship_city}<br />{o.ship_phone}</>}
        </p>
        {items.map(i => <div key={i.id}>{i.qty} × {i.title}</div>)}
        <PrintButton />
      </div>
      <div className="box">
        <div className="spread"><span>Items</span><span>{usd(o.items_cents)}</span></div>
        <div className="spread"><span>Delivery charged</span><span>{usd(o.delivery_cents)}</span></div>
        <div className="spread mute"><span>Commission</span><span>−{usd(o.commission_cents)}</span></div>
        <div className="spread"><b>{o.escrow === 'cod' ? 'You collect cash; commission charged to balance' : 'You receive'}</b><b>{usd(o.escrow === 'cod' ? o.items_cents + o.delivery_cents : payout)}</b></div>
      </div>
      {o.status === 'paid' && (
        <form action={shipOrder} className="stack box">
          <input type="hidden" name="order" value={id} />
          <label>Courier tracking link (optional)<input name="tracking" type="url" placeholder="https://…" /></label>
          <button className="btn">Mark as shipped</button>
        </form>
      )}
      {o.status === 'shipped' && (
        <form action={deliveredOrder} className="box">
          <input type="hidden" name="order" value={id} />
          <p className="mute">Delivered it yourself or the courier confirmed? Mark it delivered. The buyer then has 3 days to confirm or complain before payment is released.</p>
          <button className="btn">Mark as delivered</button>
        </form>
      )}
      {o.status === 'disputed' && <div className="note">The buyer opened a dispute. Reply below with photos or proof of delivery; our team decides within 48 hours.</div>}
      <h2>Chat with {o.buyer_name || 'buyer'}</h2>
      <Chat me={user.id} buyer={o.buyer_id} seller={user.id} back={`/seller/orders/${id}`} orderId={id} />
    </>
  );
}
