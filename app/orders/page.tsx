import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { usd } from '@/lib/money';
import { Status } from '@/components/Status';
export default async function Orders() {
  const u = await requireUser('/orders');
  const rows = await q<any>(
    `SELECT o.id, o.number, o.status, o.created_at, o.items_cents+o.delivery_cents total, s.shop_name,
            (SELECT string_agg(title, ', ') FROM order_items WHERE order_id=o.id) titles
       FROM orders o JOIN sellers s ON s.user_id=o.seller_id WHERE o.buyer_id=$1 AND o.status<>'awaiting_payment' ORDER BY o.created_at DESC`, [u.id]);
  return (
    <>
      <h1>Your orders</h1>
      {!rows.length && <p className="mute">No orders yet.</p>}
      {rows.map(o => (
        <Link key={o.id} href={`/orders/${o.id}`} className="line" style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="grow"><b>{o.number}</b> · {o.shop_name}<br /><span className="mute">{o.titles}</span></div>
          <div style={{ textAlign: 'right' }}><b>{usd(o.total)}</b><br /><Status s={o.status} /></div>
        </Link>
      ))}
    </>
  );
}
