import Link from 'next/link';
import { Price } from './Price';

export type CardListing = { id: string; title: string; price_cents: number; was_cents: number | null; images: string[];
  shop_name: string; city: string; rating: number | null; reviews: number; condition: string };

export function ListingCard({ l, rate }: { l: CardListing; rate: number }) {
  const off = l.was_cents && l.was_cents > l.price_cents ? Math.round(100 - (l.price_cents * 100) / l.was_cents) : 0;
  return (
    <Link href={`/p/${l.id}`} className="card">
      <img className="art" src={l.images[0] || '/placeholder.svg'} alt="" loading="lazy" decoding="async" />
      {off ? <span className="tag">-{off}%</span> : null}
      <div className="info">
        <span className="name">{l.title}</span>
        <span className="seller">{l.shop_name} · {l.city}{l.condition !== 'new' ? ' · ' + l.condition : ''}</span>
        {l.rating ? <span className="stars">★ {Number(l.rating).toFixed(1)} <span className="mute">({l.reviews})</span></span> : null}
        <Price cents={l.price_cents} was={l.was_cents} rate={rate} />
      </div>
    </Link>
  );
}
