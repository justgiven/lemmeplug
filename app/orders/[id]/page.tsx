import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { usd } from '@/lib/money';
import { DISPUTE_DAYS } from '@/lib/orders';
import { Status } from '@/components/Status';
import { Chat } from '@/components/Chat';
import { confirmDelivery, dispute, review } from '../actions';

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUser(`/orders/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const o = await one<any>(
    `SELECT o.*, s.shop_name, c.method, c.ref, pp.name pp_name, pp.address pp_address, d.status dispute_status, d.resolution
       FROM orders o JOIN sellers s ON s.user_id=o.seller_id JOIN checkouts c ON c.id=o.checkout_id
       LEFT JOIN pickup_points pp ON pp.id=o.pickup_point_id LEFT JOIN disputes d ON d.order_id=o.id
      WHERE o.id=$1 AND o.buyer_id=$2`, [id, u.id]);
  if (!o) notFound();
  const [items, events, rev] = await Promise.all([
    q<any>('SELECT * FROM order_items WHERE order_id=$1', [id]),
    q<any>('SELECT * FROM order_events WHERE order_id=$1 ORDER BY id', [id]),
    one<any>('SELECT rating, body FROM reviews WHERE order_id=$1', [id]),
  ]);
  const canConfirm = ['shipped', 'delivered'].includes(o.status);
  const canDispute = ['paid', 'shipped', 'delivered'].includes(o.status);
  return (
    <>
      <h1>Order {o.number}</h1>
      <p><Status s={o.status} /> <Status s={o.escrow} /> <span className="mute">from {o.shop_name}</span></p>
      <div className="box">
        {items.map(i => <div key={i.id} className="spread"><span>{i.qty} × {i.title}</span><span>{usd(i.price_cents * i.qty)}</span></div>)}
        <div className="spread mute"><span>Delivery</span><span>{usd(o.delivery_cents)}</span></div>
        <div className="spread"><b>Total</b><b>{usd(o.items_cents + o.delivery_cents)}</b></div>
        <p className="mute" style={{ marginBottom: 0 }}>{o.delivery_method === 'pickup' ? `Collect at ${o.pp_name}, ${o.pp_address}` : `To ${o.ship_name}, ${o.ship_line1}, ${o.ship_city}`}</p>
        {o.tracking_url && <p><a href={o.tracking_url} target="_blank" rel="noopener noreferrer">Track with the courier →</a></p>}
      </div>
      {canConfirm && (
        <div className="ok">
          <b>Got it?</b> Confirm so the seller gets paid. {o.status === 'delivered' && `If you do nothing, payment is released ${DISPUTE_DAYS} days after delivery.`}
          <form action={confirmDelivery} style={{ marginTop: 8 }}><input type="hidden" name="order" value={id} /><button className="btn">Yes, I received it in good condition</button></form>
        </div>
      )}
      {o.status === 'disputed' && <div className="note">Dispute open. Your payment is on hold while our team reviews it.</div>}
      {o.resolution && <div className="note">Dispute result: {o.resolution}</div>}
      {canDispute && (
        <details className="box"><summary>Problem with this order?</summary>
          <form action={dispute} className="stack" style={{ marginTop: 10 }}>
            <input type="hidden" name="order" value={id} />
            <label>What happened<select name="reason"><option>Not delivered</option><option>Not as described</option><option>Damaged</option><option>Wrong item</option><option>Other</option></select></label>
            <label>Details<textarea name="details" placeholder="Tell us what happened. Add photos in the chat with the seller." /></label>
            <button className="btn red">Open a dispute</button>
          </form>
        </details>
      )}
      {o.status === 'completed' && !rev && (
        <form action={review} className="box stack">
          <b>Rate {o.shop_name}</b>
          <input type="hidden" name="order" value={id} />
          <select name="rating" defaultValue="5" aria-label="Rating">{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{'★'.repeat(n)}</option>)}</select>
          <textarea name="body" placeholder="How was it?" />
          <button className="btn">Post review</button>
        </form>
      )}
      {rev && <p>Your review: <span className="stars">{'★'.repeat(rev.rating)}</span> {rev.body}</p>}
      <h2>Chat with {o.shop_name}</h2>
      <Chat me={u.id} buyer={u.id} seller={o.seller_id} back={`/orders/${id}`} orderId={id} />
      <h2>History</h2>
      <ul className="timeline">{events.map(e => <li key={e.id}><b>{e.kind.replace(/_/g, ' ')}</b> <span className="mute">{new Date(e.created_at).toLocaleString('en-GB', { timeZone: 'Africa/Harare' })}</span>{e.note && <div className="mute">{e.note}</div>}</li>)}</ul>
    </>
  );
}
