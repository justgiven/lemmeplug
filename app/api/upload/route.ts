import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { one } from '@/lib/db';

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), 'uploads');
const TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

/** Seller photo upload. Photos are compressed in the browser first (see PhotoPicker) to save data. */
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u || !(await one('SELECT 1 FROM sellers WHERE user_id=$1', [u.id]))) return NextResponse.json({ error: 'Sellers only' }, { status: 403 });
  const f = (await req.formData()).get('file');
  if (!(f instanceof File) || !TYPES[f.type]) return NextResponse.json({ error: 'Upload a JPG, PNG or WebP photo' }, { status: 400 });
  if (f.size > 1_500_000) return NextResponse.json({ error: 'Photo too large (max 1.5 MB after compression)' }, { status: 400 });
  const name = crypto.randomBytes(12).toString('hex') + '.' + TYPES[f.type];
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, name), Buffer.from(await f.arrayBuffer()));
  return NextResponse.json({ url: `/api/img/${name}` });
}
