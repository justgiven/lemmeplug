import { notFound } from 'next/navigation';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Dev only: every WhatsApp / email / SMS the app tried to send, newest first. */
export default async function Outbox() {
  if (process.env.DEV_MODE !== 'true') notFound();
  const rows = await q<any>('SELECT * FROM notifications ORDER BY id DESC LIMIT 100');
  return (
    <div className="outbox">
      <h1>Message outbox (dev)</h1>
      <p className="sub">What buyers and sellers would receive. Add WhatsApp, SMTP and SMS keys in .env.local to send for real.</p>
      {rows.map(r => (
        <div key={r.id}>
          <div className="mute" style={{ fontSize: 12 }}>{r.channel.toUpperCase()} → {r.to_addr} · {r.event} · {r.status} via {r.provider || '—'} {r.error ? `· ${r.error}` : ''} · {new Date(r.created_at).toLocaleTimeString('en-GB', { timeZone: 'Africa/Harare' })}</div>
          <div className={`msg ${r.channel}`}>{r.subject ? <b>{r.subject}{'\n'}</b> : null}{r.body}</div>
        </div>
      ))}
    </div>
  );
}
