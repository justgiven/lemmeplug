import { q } from '@/lib/db';
import { sendMessage } from '@/app/orders/actions';

export async function Chat({ me, buyer, seller, back, orderId, listingId }: { me: string; buyer: string; seller: string; back: string; orderId?: string; listingId?: string }) {
  const msgs = await q<any>('SELECT sender_id, body, created_at FROM messages WHERE buyer_id=$1 AND seller_id=$2 ORDER BY created_at', [buyer, seller]);
  return (
    <div>
      <div className="chat">
        {msgs.length ? msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.sender_id === me ? 'me' : ''}`}>{m.body}<div className="mute" style={{ fontSize: 11 }}>{new Date(m.created_at).toLocaleString('en-GB', { timeZone: 'Africa/Harare' })}</div></div>
        )) : <p className="mute">No messages yet.</p>}
      </div>
      <form action={sendMessage} className="row" style={{ marginTop: 8 }}>
        <input type="hidden" name="buyer" value={buyer} /><input type="hidden" name="seller" value={seller} />
        <input type="hidden" name="back" value={back} />
        {orderId && <input type="hidden" name="order" value={orderId} />}
        {listingId && <input type="hidden" name="listing" value={listingId} />}
        <input name="body" placeholder="Write a message" required style={{ flex: 1 }} aria-label="Message" />
        <button className="btn sm" style={{ flex: 'none' }}>Send</button>
      </form>
    </div>
  );
}
