import { notFound, redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { one } from '@/lib/db';
export default async function NewThread({ searchParams }: { searchParams: Promise<{ listing?: string }> }) {
  const { listing } = await searchParams;
  const u = await requireUser(`/messages/new?listing=${listing}`);
  const l = await one<any>('SELECT seller_id FROM listings WHERE id=$1', [listing]);
  if (!l) notFound();
  if (l.seller_id === u.id) redirect('/seller');
  redirect(`/messages/t/${u.id}/${l.seller_id}`);
}
