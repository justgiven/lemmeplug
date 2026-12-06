import { requireSeller } from '@/lib/auth';
import { q } from '@/lib/db';
import { CITIES } from '@/lib/catalog';
import { ListingForm } from '../ListingForm';

export default async function NewListing() {
  await requireSeller();
  const cats = await q<any>('SELECT slug, name FROM categories ORDER BY sort');
  return (<><h1>New listing</h1><ListingForm cats={cats} cities={CITIES} /></>);
}
