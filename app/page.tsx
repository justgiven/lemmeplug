import Link from 'next/link';
import { q } from '@/lib/db';
import { searchListings, zigRate } from '@/lib/catalog';
import { ListingCard } from '@/components/ListingCard';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const [cats, items, deals, rate] = await Promise.all([
    q<{ slug: string; name: string }>('SELECT slug, name FROM categories ORDER BY sort'),
    searchListings({ limit: 24 }),
    searchListings({ sort: 'new', limit: 60 }).then(r => r.filter((l: any) => l.was_cents && l.was_cents > l.price_cents).slice(0, 4)),
    zigRate(),
  ]);
  return (
    <>
      <h1>Buy from real sellers. Pay safely.</h1>
      <p className="sub">Your money is held until your order arrives. Pay with EcoCash, InnBucks, OneMoney, card, or cash on delivery in Harare and Bulawayo.</p>
      <div className="cats">
        {cats.map(c => <Link key={c.slug} className="chip" href={`/search?cat=${c.slug}`}>{c.name}</Link>)}
      </div>
      {deals.length > 0 && <>
        <div className="deal"><b>Deals this week</b>Price drops from verified sellers.</div>
        <div className="grid">{deals.map((l: any) => <ListingCard key={l.id} l={l} rate={rate} />)}</div>
      </>}
      <h2>Just listed</h2>
      <div className="grid">{items.map((l: any) => <ListingCard key={l.id} l={l} rate={rate} />)}</div>
    </>
  );
}
