import Link from 'next/link';
import { q } from '@/lib/db';
import { searchListings, zigRate, CITIES } from '@/lib/catalog';
import { ListingCard } from '@/components/ListingCard';

export default async function Search({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const [cats, items, rate] = await Promise.all([
    q<{ slug: string; name: string }>('SELECT slug, name FROM categories ORDER BY sort'),
    searchListings({ q: sp.q, cat: sp.cat, city: sp.city, cond: sp.cond, min: Number(sp.min) || undefined, max: Number(sp.max) || undefined, sort: sp.sort }),
    zigRate(),
  ]);
  const catName = cats.find(c => c.slug === sp.cat)?.name;
  const link = (patch: Record<string, string | undefined>) => '/search?' + new URLSearchParams(
    Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <>
      <h1>{sp.q ? `“${sp.q}”` : catName || 'All listings'}</h1>
      <div className="cats">
        <Link className={`chip ${!sp.cat ? 'on' : ''}`} href={link({ cat: undefined })}>All</Link>
        {cats.map(c => <Link key={c.slug} className={`chip ${sp.cat === c.slug ? 'on' : ''}`} href={link({ cat: c.slug })}>{c.name}</Link>)}
      </div>
      <form className="filters" action="/search">
        {sp.q && <input type="hidden" name="q" value={sp.q} />}
        {sp.cat && <input type="hidden" name="cat" value={sp.cat} />}
        <select name="city" defaultValue={sp.city || ''} aria-label="City"><option value="">Any city</option>{CITIES.map(c => <option key={c}>{c}</option>)}</select>
        <select name="cond" defaultValue={sp.cond || ''} aria-label="Condition"><option value="">Any condition</option><option value="new">New</option><option value="used">Used</option><option value="refurbished">Refurbished</option></select>
        <input name="min" type="number" min="0" placeholder="Min $" defaultValue={sp.min} aria-label="Minimum price" />
        <input name="max" type="number" min="0" placeholder="Max $" defaultValue={sp.max} aria-label="Maximum price" />
        <select name="sort" defaultValue={sp.sort || ''} aria-label="Sort"><option value="">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="rated">Best rated sellers</option></select>
        <button className="btn sm">Apply</button>
      </form>
      <p className="mute">{items.length} result{items.length === 1 ? '' : 's'}</p>
      <div className="grid">{items.map((l: any) => <ListingCard key={l.id} l={l} rate={rate} />)}</div>
      {!items.length && <div className="box">Nothing matches yet. Try fewer filters, or <Link href="/sell">start selling it yourself</Link>.</div>}
    </>
  );
}
