'use client';
import { useActionState } from 'react';
import { saveProfile, type FormState } from '../actions';

export function ProfileForm({ u, next }: { u: any; next?: string }) {
  const [s, act, pending] = useActionState<FormState, FormData>(saveProfile, null);
  return (
    <form action={act} className="stack">
      {next && <input type="hidden" name="next" value={next} />}
      <label>Your name<input name="name" defaultValue={u.name} required maxLength={80} /></label>
      <label>Email (for receipts)<input name="email" type="email" defaultValue={u.email || ''} /></label>
      <label>Theme
        <select name="theme" defaultValue={u.theme}>
          <option value="light">Light</option><option value="dark">Dark</option><option value="system">Follow my phone</option>
        </select>
      </label>
      <label className="inline"><input type="checkbox" name="wa" defaultChecked={u.whatsapp_opt_in} /> Order updates on WhatsApp</label>
      <label className="inline"><input type="checkbox" name="em" defaultChecked={u.email_opt_in} /> Order updates by email</label>
      <label className="inline"><input type="checkbox" name="low_data" defaultChecked={u.low_data} /> Low-data mode (smaller pictures)</label>
      {s?.error && <div className="err">{s.error}</div>}
      {s?.ok && <div className="ok">{s.ok}</div>}
      <button className="btn" disabled={pending}>Save</button>
    </form>
  );
}
