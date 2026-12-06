'use client';
import { useActionState } from 'react';
import { requestCode, verifyCode, type FormState } from '../actions';

export function LoginForm({ next }: { next: string }) {
  const [s1, ask, p1] = useActionState<FormState, FormData>(requestCode, null);
  const [s2, check, p2] = useActionState<FormState, FormData>(verifyCode, null);
  const st = s2 ?? s1;
  if (st?.step === 'code') {
    return (
      <form action={check} className="stack">
        <p>We sent a 6-digit code to <b>{st.phone}</b> on WhatsApp (or SMS).</p>
        {s1?.devCode && <div className="note">Dev mode: your code is <b>{s1.devCode}</b></div>}
        <input type="hidden" name="phone" value={st.phone} />
        <input type="hidden" name="next" value={next} />
        <label>Code<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus /></label>
        {s2?.error && <div className="err">{s2.error}</div>}
        <button className="btn full" disabled={p2}>{p2 ? 'Checking…' : 'Sign in'}</button>
      </form>
    );
  }
  return (
    <form action={ask} className="stack">
      <label>Phone number<input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0771 234 567 or +44…" required autoFocus /></label>
      {s1?.error && <div className="err">{s1.error}</div>}
      <button className="btn full" disabled={p1}>{p1 ? 'Sending…' : 'Send me a code'}</button>
      <p className="mute">Diaspora? Use your UK, SA, US or other number with the country code.</p>
    </form>
  );
}
