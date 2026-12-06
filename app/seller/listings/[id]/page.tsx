import { notFound } from 'next/navigation';
import { requireSeller } from '@/lib/auth';
import { q, one } from '@/lib/db';
import { CITIES } from '@/lib/catalog';
import { ListingForm } from '../ListingForm';

export default async function EditListing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await requireSeller();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const l = await one<any>("SELECT * FROM listings WHERE id=$1 AND seller_id=$2 AND status<>'removed'", [id, user.id]);
  if (!l) notFound();
  const cats = await q<any>('SELECT slug, name FROM categories ORDER BY sort');
  return (<><h1>Edit listing</h1>{l.flagged && <div className="err">This listing was flagged by our team and is hidden from search.</div>}<ListingForm l={l} cats={cats} cities={CITIES} /></>);
}
