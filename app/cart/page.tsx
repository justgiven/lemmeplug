import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { zigRate } from '@/lib/catalog';
import { usd, zig } from '@/lib/money';
import { setCartQty } from '../actions';

export default async function Cart() {
  const u = await requireUser('/cart');
  const [items, rate] = await Promise.all([q<any>(
    `SELECT ci.qty, l.id, l.title, l.price_cents, l.images, l.stock, s.shop_name, s.user_id seller_id
       FROM cart_items ci JOIN listings l ON l.id=ci.listing_id JOIN sellers s ON s.user_id=l.seller_id
      WHERE ci.user_id=$1 ORDER BY s.shop_name, l.title`, [u.id]), zigRate()]);
  const total = items.reduce((a, i) => a + i.price_cents * i.qty, 0);
  const shops = [...new Set(items.map(i => i.shop_name))];
  if (!items.length) return (<><h1>Your cart</h1><p className="mute">Your cart is empty.</p><Link className="btn" href="/">Start shopping</Link></>);
  return (
    <>
      <h1>Your cart</h1>
      <p className="sub">{shops.length > 1 ? `Items from ${shops.length} sellers. One payment, each seller ships separately.` : `From ${shops[0]}`}</p>
      {shops.map(shop => (
        <div key={shop} className="box"><b>{shop}</b>
          {items.filter(i => i.shop_name === shop).map(i => (
            <div className="line" key={i.id}>
              <img src={i.images[0] || '/placeholder.svg'} alt="" />
              <div className="grow"><Link href={`/p/${i.id}`}>{i.title}</Link><br /><b>{usd(i.price_cents)}</b>{i.qty > i.stock && <div className="err">Only {i.stock} left</div>}</div>
              <form action={setCartQty} className="row">
                <input type="hidden" name="listing" value={i.id} />
                <input name="qty" type="number" min={0} max={99} defaultValue={i.qty} style={{ width: 64 }} aria-label="Quantity" />
                <button className="btn ghost sm">Update</button>
              </form>
            </div>
          ))}
        </div>
      ))}
      <div className="spread"><span>Items total</span><span className="price">{usd(total)}</span></div>
      <div className="zig" style={{ textAlign: 'right' }}>≈ {zig(total, rate)} · delivery chosen at checkout</div>
      <Link className="btn full" href="/checkout" style={{ marginTop: 12 }}>Go to checkout</Link>
    </>
  );
}
