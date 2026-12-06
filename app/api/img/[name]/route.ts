import fs from 'node:fs/promises';
import path from 'node:path';

const DIR = process.env.UPLOAD_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), 'uploads');
const CT: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-f0-9]{24}\.(webp|jpg|png)$/.test(name)) return new Response('not found', { status: 404 });
  try {
    const buf = await fs.readFile(path.join(DIR, name));
    return new Response(new Uint8Array(buf), {
      headers: { 'content-type': CT[name.split('.')[1]], 'cache-control': 'public, max-age=31536000, immutable' },
    });
  } catch {
    return new Response('not found', { status: 404 });
  }
}
