import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { one, q } from './db';

export type User = {
  id: string; phone: string | null; email: string | null; name: string;
  role: 'buyer' | 'seller' | 'admin'; theme: string; low_data: boolean;
  whatsapp_opt_in: boolean; email_opt_in: boolean;
};

const COOKIE = 'lp_session';
const sha = (s: string) => crypto.createHash('sha256').update(s + (process.env.APP_SECRET || '')).digest('hex');

export async function createOtp(phone: string): Promise<string> {
  const recent = await one<{ n: number }>(
    "SELECT count(*)::int n FROM otp_codes WHERE phone=$1 AND created_at > now() - interval '10 minutes'", [phone]);
  if ((recent?.n ?? 0) >= 5) throw new Error('Too many codes requested. Try again in 10 minutes.');
  const code = String(crypto.randomInt(100000, 1000000));
  await q("INSERT INTO otp_codes(phone, code_hash, expires_at) VALUES ($1,$2, now() + interval '10 minutes')", [phone, sha(code)]);
  return code;
}

export async function verifyOtp(phone: string, code: string): Promise<boolean> {
  const row = await one<{ id: number; code_hash: string; attempts: number }>(
    'SELECT id, code_hash, attempts FROM otp_codes WHERE phone=$1 AND used=false AND expires_at>now() ORDER BY created_at DESC LIMIT 1', [phone]);
  if (!row || row.attempts >= 5) return false;
  if (row.code_hash !== sha(code.trim())) {
    await q('UPDATE otp_codes SET attempts=attempts+1 WHERE id=$1', [row.id]);
    return false;
  }
  await q('UPDATE otp_codes SET used=true WHERE id=$1', [row.id]);
  return true;
}

export async function startSession(userId: string) {
  const token = crypto.randomBytes(32).toString('base64url');
  await q("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '60 days')", [sha(token), userId]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 60,
  });
}

export async function endSession() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await q('DELETE FROM sessions WHERE token_hash=$1', [sha(t)]);
  jar.delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  return one<User>(
    'SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()', [sha(t)]);
}

export async function requireUser(next = '/'): Promise<User> {
  const u = await currentUser();
  if (!u) redirect('/login?next=' + encodeURIComponent(next));
  return u;
}

export async function requireSeller(): Promise<{ user: User; seller: any }> {
  const user = await requireUser('/seller');
  const seller = await one('SELECT * FROM sellers WHERE user_id=$1', [user.id]);
  if (!seller) redirect('/sell');
  return { user, seller };
}

export async function requireAdmin(): Promise<User> {
  const user = await requireUser('/admin');
  if (user.role !== 'admin') redirect('/');
  return user;
}
