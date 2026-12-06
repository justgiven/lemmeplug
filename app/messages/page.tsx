import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
export default async function Messages() {
  const u = await requireUser('/messages');
  const threads = await q<any>(
    `SELECT DISTINCT ON (m.buyer_id, m.seller_id) m.buyer_id, m.seller_id, m.body, m.created_at, s.shop_name, b.name buyer_name
       FROM messages m JOIN sellers s ON s.user_id=m.seller_id JOIN users b ON b.id=m.buyer_id
      WHERE m.buyer_id=$1 OR m.seller_id=$1 ORDER BY m.buyer_id, m.seller_id, m.created_at DESC`, [u.id]);
  return (
    <>
      <h1>Messages</h1>
      {!threads.length && <p className="mute">No conversations yet. Use “Ask the seller” on any listing.</p>}
      {threads.map(t => (
        <Link key={t.buyer_id + t.seller_id} className="line" href={`/messages/t/${t.buyer_id}/${t.seller_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="grow"><b>{t.seller_id === u.id ? (t.buyer_name || 'Buyer') : t.shop_name}</b><br /><span className="mute">{t.body.slice(0, 80)}</span></div>
        </Link>
      ))}
    </>
  );
}
