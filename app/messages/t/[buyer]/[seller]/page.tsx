import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { one } from '@/lib/db';
import { Chat } from '@/components/Chat';
export default async function Thread({ params }: { params: Promise<{ buyer: string; seller: string }> }) {
  const { buyer, seller } = await params;
  const u = await requireUser('/messages');
  if (u.id !== buyer && u.id !== seller) notFound();
  const s = await one<any>('SELECT shop_name FROM sellers WHERE user_id=$1', [seller]);
  const b = await one<any>('SELECT name FROM users WHERE id=$1', [buyer]);
  if (!s || !b) notFound();
  return (<><h1>{u.id === buyer ? s.shop_name : b.name || 'Buyer'}</h1>
    <p className="sub">Phone numbers stay hidden until there is an order. Keep payments inside LemmePlug to stay protected.</p>
    <Chat me={u.id} buyer={buyer} seller={seller} back={`/messages/t/${buyer}/${seller}`} /></>);
}
