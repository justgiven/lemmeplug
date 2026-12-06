import { q, setting } from './db';
export const zigRate = async () => Number(await setting('zig_rate', '26.8'));
export const CITIES = ['Harare', 'Bulawayo', 'Chitungwiza', 'Mutare', 'Gweru', 'Kwekwe', 'Masvingo', 'Kadoma', 'Marondera', 'Victoria Falls', 'Other'];

const CARD_SELECT = `SELECT l.id, l.title, l.price_cents, l.was_cents, l.images, l.city, l.condition, s.shop_name,
  (SELECT avg(rating) FROM reviews r WHERE r.seller_id=l.seller_id) rating,
  (SELECT count(*)::int FROM reviews r WHERE r.seller_id=l.seller_id) reviews
  FROM listings l JOIN sellers s ON s.user_id=l.seller_id`;

export async function searchListings(f: { q?: string; cat?: string; city?: string; cond?: string; min?: number; max?: number; sort?: string; limit?: number }) {
  const where = ["l.status='active'", "s.status='approved'", 'l.stock>0', 'NOT l.flagged'];
  const p: unknown[] = [];
  if (f.q) { p.push(f.q); where.push(`(l.search @@ plainto_tsquery('simple',$${p.length}) OR l.title ILIKE '%'||$${p.length}||'%')`); }
  if (f.cat) { p.push(f.cat); where.push(`l.category=$${p.length}`); }
  if (f.city) { p.push(f.city); where.push(`l.city=$${p.length}`); }
  if (f.cond) { p.push(f.cond); where.push(`l.condition=$${p.length}`); }
  if (f.min) { p.push(Math.round(f.min * 100)); where.push(`l.price_cents>=$${p.length}`); }
  if (f.max) { p.push(Math.round(f.max * 100)); where.push(`l.price_cents<=$${p.length}`); }
  const order = { low: 'l.price_cents ASC', high: 'l.price_cents DESC', new: 'l.created_at DESC', rated: 'rating DESC NULLS LAST' }[f.sort || ''] || 'l.created_at DESC';
  p.push(f.limit ?? 60);
  return q(`${CARD_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT $${p.length}`, p);
}

export async function listingsByIds(ids: string[]) {
  if (!ids.length) return [];
  return q(`${CARD_SELECT} WHERE l.id = ANY($1)`, [ids]);
}
