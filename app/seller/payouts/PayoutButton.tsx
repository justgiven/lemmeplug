'use client';
import { useActionState } from 'react';
import { askPayout } from '../actions';
import type { FormState } from '../../actions';

export function PayoutButton({ disabled }: { disabled: boolean }) {
  const [s, act, pending] = useActionState<FormState, FormData>(askPayout, null);
  return (
    <form action={act}>
      {s?.error && <div className="err">{s.error}</div>}
      {s?.ok && <div className="ok">{s.ok}</div>}
      <button className="btn" disabled={disabled || pending}>{disabled ? 'Minimum payout is $5.00' : 'Withdraw my balance'}</button>
    </form>
  );
}
