import Link from 'next/link';
import { requireSeller } from '@/lib/auth';
import { q, one } from '@/lib/db';
import { usd } from '@/lib/money';
import { sellerBalance } from '@/lib/orders';
import { Status } from '@/components/Status';

export default async function SellerHome() {
  const { user, seller } = await requireSeller();
  const [toShip, recent, listings, stats, balance, rating] = await Promise.all([
    one<{ n: number }>("SELECT count(*)::int n FROM orders WHERE seller_id=$1 AND status='paid'", [user.id]),
    q<any>(`SELECT o.id, o.number, o.status, o.ship_by, o.items_cents, (SELECT string_agg(title, ', ') FROM order_items WHERE order_id=o.id) titles
              FROM orders o WHERE seller_id=$1 AND status<>'awaiting_payment' ORDER BY created_at DESC LIMIT 10`, [user.id]),
    q<any>("SELECT id, title, price_cents, stock, status, images FROM listings WHERE seller_id=$1 AND status<>'removed' ORDER BY created_at DESC", [user.id]),
    one<any>(`SELECT count(*)::int orders, coalesce(sum(items_cents),0)::int revenue FROM orders
               WHERE seller_id=$1 AND status IN ('paid','shipped','delivered','completed') AND created_at > now() - interval '30 days'`, [user.id]),
    sellerBalance(user.id),
    one<any>('SELECT avg(rating) r, count(*)::int n FROM reviews WHERE seller_id=$1', [user.id]),
  ]);
  return (
    <>
      <div className="spread"><h1>{seller.shop_name}</h1><Status s={seller.status} /></div>
      {seller.status === 'pending' && <div className="note">We are checking your details. You can add listings now; they go live once you are approved.</div>}
      {seller.status === 'rejected' && <div className="err">Your application was not approved. Contact support.</div>}
      {toShip && toShip.n > 0 && <div className="deal"><b>{toShip.n} paid order{toShip.n > 1 ? 's' : ''} to ship</b>Ship within 2 days to keep your rating high.</div>}
      <div className="kpis">
        <div className="kpi"><span className="mute">Orders (30 days)</span><b>{stats.orders}</b></div>
        <div className="kpi"><span className="mute">Sales (30 days)</span><b>{usd(stats.revenue)}</b></div>
        <div className="kpi"><span className="mute">Balance</span><b>{usd(balance)}</b></div>
        <div className="kpi"><span className="mute">Rating</span><b>{rating?.n ? `★ ${Number(rating.r).toFixed(1)}` : '—'}</b><span className="mute">{rating?.n || 0} reviews</span></div>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <Link className="btn" href="/seller/listings/new">+ New listing</Link>
        <Link className="btn ghost" href="/seller/payouts">Payouts</Link>
        <Link className="btn ghost" href="/messages">Messages</Link>
        <Link className="btn ghost" href="/seller/settings">Shop settings</Link>
      </div>
      <h2>Orders</h2>
      {!recent.length && <p className="mute">No orders yet.</p>}
      {recent.map(o => (
        <Link key={o.id} href={`/seller/orders/${o.id}`} className="line" style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="grow"><b>{o.number}</b> <span className="mute">{o.titles}</span>{o.status === 'paid' && <div className="mute">Ship by {new Date(o.ship_by).toLocaleDateString('en-GB', { timeZone: 'Africa/Harare' })}</div>}</div>
          <div style={{ textAlign: 'right' }}>{usd(o.items_cents)}<br /><Status s={o.status} /></div>
        </Link>
      ))}
      <h2>Listings</h2>
      {listings.map(l => (
        <div className="line" key={l.id}>
          <img src={l.images[0] || '/placeholder.svg'} alt="" />
          <div className="grow"><Link href={`/p/${l.id}`}>{l.title}</Link><br /><span className="mute">{usd(l.price_cents)} · {l.stock} in stock · {l.status}</span></div>
          <Link className="btn ghost sm" href={`/seller/listings/${l.id}`}>Edit</Link>
        </div>
      ))}
    </>
  );
}
