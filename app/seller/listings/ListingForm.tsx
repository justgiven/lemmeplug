'use client';
import { useActionState, useState } from 'react';
import { saveListing } from '../actions';
import type { FormState } from '../../actions';

/** Shrink a phone photo to max 1000px WebP in the browser before upload (saves the seller's data bundle). */
async function compress(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('compress failed'))), 'image/webp', 0.75));
}

export function ListingForm({ l, cats, cities }: { l?: any; cats: { slug: string; name: string }[]; cities: string[] }) {
  const [s, act, pending] = useActionState<FormState, FormData>(saveListing, null);
  const [images, setImages] = useState<string[]>(l?.images || []);
  const [busy, setBusy] = useState('');
  const variants = (l?.variants || []).map((v: any) => `${v.name}: ${v.options.join(', ')}`).join('; ');

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []).slice(0, 8 - images.length);
    for (const f of files) {
      setBusy(`Uploading ${f.name}…`);
      try {
        const blob = await compress(f);
        const fd = new FormData();
        fd.append('file', new File([blob], 'photo.webp', { type: 'image/webp' }));
        const r = await fetch('/api/upload', { method: 'POST', body: fd }).then(r => r.json());
        if (r.url) setImages(x => [...x, r.url]); else alert(r.error);
      } catch { setBusy('Upload failed. Try again.'); return; }
    }
    setBusy('');
    e.target.value = '';
  }

  return (
    <form action={act} className="stack">
      {l && <input type="hidden" name="id" value={l.id} />}
      <input type="hidden" name="images" value={images.join('\n')} />
      <div>
        <b>Photos</b> <span className="mute">(up to 8; the first is the cover)</span>
        <div className="row" style={{ marginTop: 6 }}>
          {images.map(src => (
            <div key={src} style={{ position: 'relative', flex: 'none' }}>
              <img src={src} alt="" style={{ width: 96, height: 72, objectFit: 'cover', borderRadius: 8 }} />
              <button type="button" onClick={() => setImages(images.filter(i => i !== src))} aria-label="Remove photo"
                style={{ position: 'absolute', top: 2, right: 2, border: 0, borderRadius: 99, width: 24, height: 24 }}>×</button>
            </div>
          ))}
          {images.length < 8 && <label className="btn ghost sm" style={{ flex: 'none' }}>+ Add photos<input type="file" accept="image/*" multiple onChange={onPick} hidden /></label>}
        </div>
        {busy && <p className="mute">{busy}</p>}
      </div>
      <label>Title<input name="title" defaultValue={l?.title} required maxLength={120} placeholder="Samsung Galaxy A16 128GB, black" /></label>
      <label>Category<select name="category" defaultValue={l?.category}>{cats.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
      <div className="row">
        <label>Price (US$)<input name="price" type="number" step="0.01" min="0.01" defaultValue={l ? l.price_cents / 100 : ''} required /></label>
        <label>Was (optional)<input name="was" type="number" step="0.01" min="0" defaultValue={l?.was_cents ? l.was_cents / 100 : ''} /></label>
        <label>Stock<input name="stock" type="number" min="0" defaultValue={l?.stock ?? 1} required /></label>
      </div>
      <div className="row">
        <label>Condition<select name="condition" defaultValue={l?.condition || 'new'}><option value="new">New</option><option value="used">Used</option><option value="refurbished">Refurbished</option></select></label>
        <label>Ships from<select name="city" defaultValue={l?.city}>{cities.map(c => <option key={c}>{c}</option>)}</select></label>
      </div>
      <label>Options (optional)<input name="variants" defaultValue={variants} placeholder="Size: S, M, L; Colour: Red, Blue" /></label>
      <label>Description<textarea name="description" defaultValue={l?.description} rows={6} /></label>
      {l && <label className="inline"><input type="checkbox" name="paused" defaultChecked={l.status === 'paused'} /> Pause this listing</label>}
      {s?.error && <div className="err">{s.error}</div>}
      <button className="btn" disabled={pending || !!busy}>{l ? 'Save changes' : 'Publish listing'}</button>
    </form>
  );
}
