import Link from 'next/link';
import { notFound } from 'next/navigation';
import { one, q } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { zigRate } from '@/lib/catalog';
import { deliveryPrices } from '@/lib/orders';
import { usd } from '@/lib/money';
import { Price } from '@/components/Price';
import { addToCart, toggleSave } from '../../actions';
import { ShareButton } from '@/components/ShareButton';

export default async function Product({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const l = await one<any>(
    `SELECT l.*, s.shop_name, s.city seller_city, s.offers_own_delivery, s.offers_courier, s.offers_pickup, s.created_at seller_since,
       (SELECT avg(rating) FROM reviews r WHERE r.seller_id=l.seller_id) rating,
       (SELECT count(*)::int FROM reviews r WHERE r.seller_id=l.seller_id) reviews,
       (SELECT count(*)::int FROM orders o WHERE o.seller_id=l.seller_id AND o.status='completed') sales
     FROM listings l JOIN sellers s ON s.user_id=l.seller_id WHERE l.id=$1 AND l.status<>'removed'`, [id]);
  if (!l) notFound();
  const [u, rate, prices] = await Promise.all([currentUser(), zigRate(), deliveryPrices()]);
  const saved = u ? await one('SELECT 1 FROM wishlist WHERE user_id=$1 AND listing_id=$2', [u.id, id]) : null;
  const revs = await q<any>(
    `SELECT r.rating, r.body, r.created_at, u.name FROM reviews r JOIN users u ON u.id=r.buyer_id
      WHERE r.seller_id=$1 ORDER BY r.created_at DESC LIMIT 5`, [l.seller_id]);
  const opts = [
    l.offers_courier && ['Courier to your door', prices.courier],
    l.offers_pickup && ['Collect at a pickup point', prices.pickup],
    l.offers_own_delivery && [`Seller delivers (${l.seller_city})`, prices.own],
  ].filter(Boolean) as [string, number][];
  const available = l.status === 'active' && l.stock > 0;
  return (
    <div className="pdp">
      <div className="gallery">{(l.images.length ? l.images : ['/placeholder.svg']).map((src: string) => <img key={src} src={src} alt={l.title} />)}</div>
      <div>
        <h1>{l.title}</h1>
        <Price cents={l.price_cents} was={l.was_cents} rate={rate} big />
        <p className="mute">{l.condition} · {l.stock > 0 ? `${l.stock} in stock` : 'Sold out'} · ships from {l.city}</p>
        {available ? (
          <form action={addToCart} className="row">
            <input type="hidden" name="listing" value={l.id} />
            <input name="qty" type="number" min={1} max={l.stock} defaultValue={1} aria-label="Quantity" style={{ width: 80 }} />
            <button className="btn">Add to cart</button>
            <button className="btn y" name="buy" value="1">Buy now</button>
          </form>
        ) : <div className="note">This item is not available right now.</div>}
        <div className="row" style={{ marginTop: 10 }}>
          <form action={toggleSave}><input type="hidden" name="listing" value={l.id} /><button className="btn ghost sm">{saved ? '♥ Saved' : '♡ Save'}</button></form>
          <ShareButton title={l.title} />
          <Link className="btn ghost sm" href={`/messages/new?listing=${l.id}`}>Ask the seller</Link>
        </div>
        <div className="ok"><b>Buyer protection.</b> Your payment is held by LemmePlug and only released to the seller after you confirm delivery. If it does not arrive or is not as described, open a dispute and get your money back.</div>
        <div className="box">
          <b>Delivery options</b>
          {opts.map(([t, c]) => <div key={t} className="spread"><span>{t}</span><b>{usd(c)}</b></div>)}
        </div>
        <div className="box">
          <b>{l.shop_name}</b> <span className="mute">· verified seller</span><br />
          {l.rating ? <span className="stars">★ {Number(l.rating).toFixed(1)}</span> : <span className="mute">No ratings yet</span>}
          <span className="mute"> · {l.reviews} reviews · {l.sales} completed sales</span>
        </div>
        <h2>Description</h2>
        <p style={{ whiteSpace: 'pre-wrap' }}>{l.description}</p>
        <h2>Seller reviews</h2>
        {revs.length ? revs.map((r, i) => (
          <div key={i} className="line"><div className="grow"><span className="stars">{'★'.repeat(r.rating)}</span> <b>{r.name || 'Buyer'}</b><br />{r.body}</div></div>
        )) : <p className="mute">Only buyers who completed an order can review.</p>}
      </div>
    </div>
  );
}
