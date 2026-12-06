import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { zigRate, CITIES } from '@/lib/catalog';
import { deliveryPrices, COD_CITIES, COD_LIMIT_CENTS } from '@/lib/orders';
import { paynowEnabled } from '@/lib/paynow';
import { CheckoutForm } from './CheckoutForm';

export default async function Checkout() {
  const u = await requireUser('/checkout');
  const items = await q<any>(
    `SELECT ci.qty, l.id, l.title, l.price_cents, s.user_id seller_id, s.shop_name, s.city seller_city,
            s.offers_own_delivery, s.offers_courier, s.offers_pickup
       FROM cart_items ci JOIN listings l ON l.id=ci.listing_id JOIN sellers s ON s.user_id=l.seller_id WHERE ci.user_id=$1`, [u.id]);
  if (!items.length) return (<><h1>Checkout</h1><p>Your cart is empty.</p><Link href="/" className="btn">Shop</Link></>);
  const sellers: any[] = [];
  for (const i of items) {
    let s = sellers.find(x => x.id === i.seller_id);
    if (!s) sellers.push(s = { id: i.seller_id, shop: i.shop_name, city: i.seller_city, items: [], subtotal: 0,
      methods: [i.offers_courier && 'courier', i.offers_pickup && 'pickup', i.offers_own_delivery && 'own'].filter(Boolean) });
    s.items.push({ title: i.title, qty: i.qty, cents: i.price_cents * i.qty });
    s.subtotal += i.price_cents * i.qty;
  }
  const [addresses, points, prices, rate] = await Promise.all([
    q<any>('SELECT * FROM addresses WHERE user_id=$1 ORDER BY is_family, label', [u.id]),
    q<any>('SELECT id, city, name, address FROM pickup_points WHERE active ORDER BY city, name'),
    deliveryPrices(), zigRate(),
  ]);
  return (
    <>
      <h1>Checkout</h1>
      {!paynowEnabled() && <div className="note">Test mode: payments use the built-in sandbox. No real money moves.</div>}
      <CheckoutForm sellers={sellers} addresses={addresses} points={points} prices={prices} rate={rate}
        cities={CITIES} codCities={COD_CITIES} codLimit={COD_LIMIT_CENTS} buyerName={u.name} buyerPhone={u.phone || ''} />
    </>
  );
}
