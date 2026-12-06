import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { listingsByIds, zigRate } from '@/lib/catalog';
import { ListingCard } from '@/components/ListingCard';
export default async function Saved() {
  const u = await requireUser('/saved');
  const ids = (await q<{ listing_id: string }>('SELECT listing_id FROM wishlist WHERE user_id=$1', [u.id])).map(r => r.listing_id);
  const [items, rate] = await Promise.all([listingsByIds(ids), zigRate()]);
  return (<><h1>Saved</h1>{items.length ? <div className="grid">{items.map((l: any) => <ListingCard key={l.id} l={l} rate={rate} />)}</div> : <p className="mute">Tap ♡ Save on anything you like.</p>}</>);
}
