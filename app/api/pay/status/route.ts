import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { one } from '@/lib/db';
import { refreshPayment } from '@/lib/payments';

export async function GET(req: Request) {
  const u = await currentUser();
  const ref = new URL(req.url).searchParams.get('ref') || '';
  if (!u || !(await one('SELECT 1 FROM checkouts WHERE ref=$1 AND buyer_id=$2', [ref, u.id]))) return NextResponse.json({ status: 'missing' }, { status: 404 });
  return NextResponse.json({ status: await refreshPayment(ref) });
}
