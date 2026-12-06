import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { q, setting } from '@/lib/db';
import { usd } from '@/lib/money';
import { deliveryPrices } from '@/lib/orders';
import { CITIES } from '@/lib/catalog';
import { Status } from '@/components/Status';
import { setSellerStatus, setListingFlag, decideDispute, markPayoutPaid, saveSettings, addPickupPoint } from './actions';

const TABS = ['overview', 'sellers', 'orders', 'disputes', 'payouts', 'listings', 'fraud', 'settings'] as const;

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireAdmin();
  const tab = (TABS as readonly string[]).includes((await searchParams).tab || '') ? (await searchParams).tab! : 'overview';
  return (
    <>
      <h1>Operations</h1>
      <div className="cats">{TABS.map(t => <Link key={t} className={`chip ${tab === t ? 'on' : ''}`} href={`/admin?tab=${t}`}>{t[0].toUpperCase() + t.slice(1)}</Link>)}</div>
      {tab === 'overview' && <Overview />}
      {tab === 'sellers' && <Sellers />}
      {tab === 'orders' && <Orders />}
      {tab === 'disputes' && <Disputes />}
      {tab === 'payouts' && <Payouts />}
      {tab === 'listings' && <Listings />}
      {tab === 'fraud' && <Fraud />}
      {tab === 'settings' && <Settings />}
    </>
  );
}

async function Overview() {
  const [k] = await q<any>(`SELECT
    (SELECT count(*)::int FROM sellers WHERE status='pending') pending_sellers,
    (SELECT count(*)::int FROM disputes WHERE status='open') open_disputes,
    (SELECT count(*)::int FROM payouts WHERE status='requested') payouts,
    (SELECT coalesce(sum(items_cents+delivery_cents),0)::int FROM orders WHERE escrow='held') held,
    (SELECT coalesce(sum(items_cents+delivery_cents),0)::int FROM orders WHERE status NOT IN ('awaiting_payment','cancelled','refunded') AND created_at > now()-interval '30 days') gmv,
    (SELECT coalesce(sum(commission_cents),0)::int FROM orders WHERE status='completed' AND completed_at > now()-interval '30 days') commission,
    (SELECT count(*)::int FROM notifications WHERE status='failed') failed_msgs,
    (SELECT count(*)::int FROM orders WHERE status='paid' AND ship_by < now()) late`);
  return (
    <div className="kpis" style={{ marginTop: 12 }}>
      <div className="kpi"><span className="mute">Sellers to approve</span><b>{k.pending_sellers}</b></div>
      <div className="kpi"><span className="mute">Open disputes</span><b>{k.open_disputes}</b></div>
      <div className="kpi"><span className="mute">Payouts to send</span><b>{k.payouts}</b></div>
      <div className="kpi"><span className="mute">Late shipments</span><b>{k.late}</b></div>
      <div className="kpi"><span className="mute">Money held in escrow</span><b>{usd(k.held)}</b></div>
      <div className="kpi"><span className="mute">Sales, 30 days</span><b>{usd(k.gmv)}</b></div>
      <div className="kpi"><span className="mute">Commission earned, 30 days</span><b>{usd(k.commission)}</b></div>
      <div className="kpi"><span className="mute">Failed messages</span><b>{k.failed_msgs}</b></div>
    </div>
  );
}

async function Sellers() {
  const rows = await q<any>(`SELECT s.*, u.phone, u.email, u.name FROM sellers s JOIN users u ON u.id=s.user_id
                             ORDER BY (s.status='pending') DESC, s.created_at DESC LIMIT 200`);
  return (
    <table><thead><tr><th>Shop</th><th>KYC</th><th>Status</th><th></th></tr></thead><tbody>
      {rows.map(s => (
        <tr key={s.user_id}>
          <td><b>{s.shop_name}</b><br /><span className="mute">{s.name} · {s.phone} · {s.city}</span></td>
          <td>{s.kind}<br /><span className="mute">{s.id_number}</span></td>
          <td><Status s={s.status} /></td>
          <td><form action={setSellerStatus} className="row"><input type="hidden" name="id" value={s.user_id} />
            {s.status !== 'approved' && <button className="btn sm" name="status" value="approved">Approve</button>}
            {s.status === 'pending' && <button className="btn ghost sm" name="status" value="rejected">Reject</button>}
            {s.status === 'approved' && <button className="btn ghost sm" name="status" value="suspended">Suspend</button>}
          </form></td>
        </tr>
      ))}
    </tbody></table>
  );
}

async function Orders() {
  const rows = await q<any>(`SELECT o.number, o.status, o.escrow, o.items_cents+o.delivery_cents total, o.commission_cents, o.created_at,
      c.method, c.provider, c.provider_ref, s.shop_name, b.phone buyer_phone
    FROM orders o JOIN checkouts c ON c.id=o.checkout_id JOIN sellers s ON s.user_id=o.seller_id JOIN users b ON b.id=o.buyer_id
    ORDER BY o.created_at DESC LIMIT 100`);
  return (
    <table><thead><tr><th>Order</th><th>Payment</th><th>Total</th><th>Status</th></tr></thead><tbody>
      {rows.map(o => (
        <tr key={o.number}>
          <td><b>{o.number}</b><br /><span className="mute">{o.shop_name} → {o.buyer_phone}</span></td>
          <td>{o.method}<br /><span className="mute">{o.provider} {o.provider_ref}</span></td>
          <td>{usd(o.total)}<br /><span className="mute">fee {usd(o.commission_cents)}</span></td>
          <td><Status s={o.status} /> <Status s={o.escrow} /></td>
        </tr>
      ))}
    </tbody></table>
  );
}

async function Disputes() {
  const rows = await q<any>(`SELECT d.*, o.id oid, o.number, o.items_cents+o.delivery_cents total, o.tracking_url, o.shipped_at, o.delivered_at, s.shop_name
    FROM disputes d JOIN orders o ON o.id=d.order_id JOIN sellers s ON s.user_id=o.seller_id ORDER BY (d.status='open') DESC, d.created_at DESC LIMIT 100`);
  if (!rows.length) return <p className="mute">No disputes.</p>;
  return (<>{await Promise.all(rows.map(async d => {
    const chat = await q<any>(`SELECT m.body, m.created_at, m.sender_id=o.buyer_id from_buyer FROM messages m JOIN orders o ON o.id=$1
                               WHERE m.buyer_id=o.buyer_id AND m.seller_id=o.seller_id ORDER BY m.created_at`, [d.oid]);
    return (
      <div key={d.id} className="box">
        <div className="spread"><b>{d.number} · {d.shop_name} · {usd(d.total)}</b><Status s={d.status} /></div>
        <p><b>{d.reason}</b>: {d.details}</p>
        <p className="mute">Shipped {d.shipped_at ? new Date(d.shipped_at).toLocaleDateString('en-GB') : 'no'} · delivered {d.delivered_at ? new Date(d.delivered_at).toLocaleDateString('en-GB') : 'no'} {d.tracking_url && <a href={d.tracking_url}>tracking</a>}</p>
        <details><summary>Chat log ({chat.length})</summary>{chat.map((m, i) => <div key={i} className="mute">{m.from_buyer ? 'Buyer' : 'Seller'}: {m.body}</div>)}</details>
        {d.status === 'open' ? (
          <form action={decideDispute} className="row" style={{ marginTop: 8 }}>
            <input type="hidden" name="order" value={d.oid} />
            <input name="note" placeholder="Reason for decision" required style={{ flex: 2 }} />
            <button className="btn sm red" name="decision" value="refund">Refund buyer</button>
            <button className="btn sm" name="decision" value="release">Pay seller</button>
          </form>
        ) : <p className="mute">Decision: {d.resolution}</p>}
      </div>
    );
  }))}</>);
}

async function Payouts() {
  const rows = await q<any>(`SELECT p.*, s.shop_name FROM payouts p JOIN sellers s ON s.user_id=p.seller_id ORDER BY (p.status='requested') DESC, p.created_at DESC LIMIT 100`);
  return (
    <table><thead><tr><th>Seller</th><th>Amount</th><th>To</th><th>Status</th></tr></thead><tbody>
      {rows.map(p => (
        <tr key={p.id}>
          <td>{p.shop_name}<br /><span className="mute">{new Date(p.created_at).toLocaleString('en-GB')}</span></td>
          <td>{usd(p.amount_cents)}</td><td>{p.method}: {p.account}</td>
          <td>{p.status === 'requested' ? (
            <form action={markPayoutPaid} className="row"><input type="hidden" name="id" value={p.id} />
              <button className="btn sm" name="result" value="paid">Mark sent</button>
              <button className="btn ghost sm" name="result" value="failed">Failed</button></form>
          ) : <Status s={p.status} />}</td>
        </tr>
      ))}
    </tbody></table>
  );
}

async function Listings() {
  const rows = await q<any>(`SELECT l.id, l.title, l.price_cents, l.flagged, l.status, l.created_at, s.shop_name FROM listings l JOIN sellers s ON s.user_id=l.seller_id
    WHERE l.status<>'removed' ORDER BY l.flagged DESC, l.created_at DESC LIMIT 200`);
  return (
    <table><tbody>{rows.map(l => (
      <tr key={l.id}>
        <td><Link href={`/p/${l.id}`}>{l.title}</Link><br /><span className="mute">{l.shop_name} · {usd(l.price_cents)} {l.flagged && '· FLAGGED'}</span></td>
        <td><form action={setListingFlag} className="row"><input type="hidden" name="id" value={l.id} />
          <button className="btn ghost sm" name="action" value={l.flagged ? 'unflag' : 'flag'}>{l.flagged ? 'Unhide' : 'Hide'}</button>
          <button className="btn red sm" name="action" value="remove">Remove</button></form></td>
      </tr>
    ))}</tbody></table>
  );
}

async function Fraud() {
  const [newBig, disputers, badSellers, failedPays] = await Promise.all([
    q<any>(`SELECT u.phone, u.created_at, count(o.*)::int n, sum(o.items_cents)::int total FROM users u JOIN orders o ON o.buyer_id=u.id
            WHERE u.created_at > now()-interval '7 days' AND o.status<>'cancelled' GROUP BY u.id HAVING sum(o.items_cents) > 20000 OR count(o.*) > 5`),
    q<any>(`SELECT u.phone, count(*)::int n FROM disputes d JOIN orders o ON o.id=d.order_id JOIN users u ON u.id=o.buyer_id
            WHERE d.created_at > now()-interval '90 days' GROUP BY u.id HAVING count(*) >= 2`),
    q<any>(`SELECT s.shop_name, count(*)::int n FROM disputes d JOIN orders o ON o.id=d.order_id JOIN sellers s ON s.user_id=o.seller_id
            WHERE d.created_at > now()-interval '90 days' GROUP BY s.shop_name HAVING count(*) >= 2`),
    q<any>(`SELECT u.phone, count(*)::int n FROM checkouts c JOIN users u ON u.id=c.buyer_id
            WHERE c.status='failed' AND c.created_at > now()-interval '1 day' GROUP BY u.id HAVING count(*) >= 3`),
  ]);
  const Block = ({ t, rows, f }: { t: string; rows: any[]; f: (r: any) => string }) => (
    <div className="box"><b>{t}</b>{rows.length ? rows.map((r, i) => <div key={i}>{f(r)}</div>) : <div className="mute">None</div>}</div>);
  return (<>
    <Block t="New accounts (7 days) with big or many orders" rows={newBig} f={r => `${r.phone}: ${r.n} orders, ${usd(r.total)}`} />
    <Block t="Buyers with 2+ disputes (90 days)" rows={disputers} f={r => `${r.phone}: ${r.n} disputes`} />
    <Block t="Sellers with 2+ disputes (90 days)" rows={badSellers} f={r => `${r.shop_name}: ${r.n} disputes`} />
    <Block t="3+ failed payments today" rows={failedPays} f={r => `${r.phone}: ${r.n} failed`} />
    <p className="mute">Paynow amount mismatches are never auto-approved; they are logged in the server log and the checkout stays pending.</p>
  </>);
}

async function Settings() {
  const [cats, rate, prices, points] = await Promise.all([
    q<any>('SELECT * FROM categories ORDER BY sort'), setting('zig_rate', '26.8'), deliveryPrices(),
    q<any>('SELECT * FROM pickup_points ORDER BY city, name'),
  ]);
  return (<>
    <form action={saveSettings} className="stack">
      <label>ZiG per US$ (official rate)<input name="zig_rate" type="number" step="0.0001" defaultValue={rate} /></label>
      <b>Delivery prices (US$)</b>
      <div className="row">
        <label>Courier<input name="courier" type="number" step="0.01" defaultValue={prices.courier / 100} /></label>
        <label>Pickup<input name="pickup" type="number" step="0.01" defaultValue={prices.pickup / 100} /></label>
        <label>Seller delivers<input name="own" type="number" step="0.01" defaultValue={prices.own / 100} /></label>
      </div>
      <b>Commission by category (%)</b>
      {cats.map(c => <label key={c.slug}>{c.name}<input name={`cat_${c.slug}`} type="number" step="0.1" min="0" max="50" defaultValue={c.commission_bps / 100} /></label>)}
      <button className="btn">Save settings</button>
    </form>
    <h2>Pickup points</h2>
    {points.map(p => <div key={p.id} className="line"><div className="grow"><b>{p.city}</b>: {p.name}, {p.address}</div></div>)}
    <form action={addPickupPoint} className="row" style={{ marginTop: 8 }}>
      <select name="city">{CITIES.map(c => <option key={c}>{c}</option>)}</select>
      <input name="name" placeholder="Partner shop name" required /><input name="address" placeholder="Address" required />
      <button className="btn sm">Add</button>
    </form>
  </>);
}
