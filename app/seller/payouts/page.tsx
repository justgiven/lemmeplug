import { requireSeller } from '@/lib/auth';
import { q } from '@/lib/db';
import { usd } from '@/lib/money';
import { sellerBalance } from '@/lib/orders';
import { Status } from '@/components/Status';
import { PayoutButton } from './PayoutButton';

export default async function Payouts() {
  const { user, seller } = await requireSeller();
  const [balance, held, payouts, ledger] = await Promise.all([
    sellerBalance(user.id),
    q<any>("SELECT coalesce(sum(items_cents+delivery_cents-commission_cents),0)::int c FROM orders WHERE seller_id=$1 AND escrow='held'", [user.id]),
    q<any>('SELECT * FROM payouts WHERE seller_id=$1 ORDER BY created_at DESC LIMIT 20', [user.id]),
    q<any>(`SELECT l.*, o.number FROM ledger l LEFT JOIN orders o ON o.id=l.order_id WHERE l.seller_id=$1 ORDER BY l.id DESC LIMIT 30`, [user.id]),
  ]);
  return (
    <>
      <h1>Payouts</h1>
      <div className="kpis">
        <div className="kpi"><span className="mute">Available</span><b>{usd(balance)}</b></div>
        <div className="kpi"><span className="mute">On hold (awaiting delivery)</span><b>{usd(held[0].c)}</b></div>
      </div>
      <p className="mute">Paid to {seller.payout_method === 'bank' ? 'bank account' : 'EcoCash'} {seller.payout_account || '(not set)'}</p>
      <PayoutButton disabled={balance < 500} />
      <h2>Payout history</h2>
      {payouts.length ? <table><thead><tr><th>Date</th><th>Amount</th><th>Status</th></tr></thead><tbody>
        {payouts.map(p => <tr key={p.id}><td>{new Date(p.created_at).toLocaleDateString('en-GB')}</td><td>{usd(p.amount_cents)}</td><td><Status s={p.status} /></td></tr>)}
      </tbody></table> : <p className="mute">No payouts yet.</p>}
      <h2>Balance activity</h2>
      <table><tbody>{ledger.map(l => <tr key={l.id}><td>{new Date(l.created_at).toLocaleDateString('en-GB')}</td><td>{l.kind}{l.number ? ` · ${l.number}` : ''}</td><td style={{ textAlign: 'right' }}>{usd(l.amount_cents)}</td></tr>)}</tbody></table>
    </>
  );
}
