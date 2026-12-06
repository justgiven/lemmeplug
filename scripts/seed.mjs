// Demo data for local testing. Safe to re-run (skips if categories exist).
import fs from 'node:fs';
import pg from 'pg';
import { loadEnv } from './env.mjs';
loadEnv();
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const q = (s, p) => pool.query(s, p).then(r => r.rows);
if ((await q('SELECT count(*)::int n FROM categories'))[0].n > 0) { console.log('already seeded'); process.exit(0); }

const cats = [
  ['phones', 'Phones & electronics', 600], ['groceries', 'Groceries', 500], ['home', 'Home & appliances', 800],
  ['fashion', 'Fashion & beauty', 1000], ['farm', 'Farm & garden', 700], ['auto', 'Car parts', 800],
];
for (const [i, c] of cats.entries()) await q('INSERT INTO categories(slug,name,commission_bps,sort) VALUES ($1,$2,$3,$4)', [...c, i]);
for (const [city, name, address] of [
  ['Harare', 'Sam Levy\'s Village kiosk', 'Borrowdale, Harare'], ['Harare', 'Avondale shops partner', 'King George Rd, Avondale'],
  ['Harare', 'Copacabana rank partner', 'Cnr Mbuya Nehanda & Kaguvi, CBD'], ['Bulawayo', 'Bulawayo CBD partner', 'Fort St & 9th Ave'],
]) await q('INSERT INTO pickup_points(city,name,address) VALUES ($1,$2,$3)', [city, name, address]);
await q("INSERT INTO settings VALUES ('zig_rate','26.8'),('delivery_prices','{\"own\":300,\"courier\":500,\"pickup\":200}') ON CONFLICT DO NOTHING");

const admin = (await q("INSERT INTO users(phone,email,name,role) VALUES ('+263770000001','admin@example.com','Admin','admin') RETURNING id"))[0].id;
const buyer = (await q("INSERT INTO users(phone,email,name) VALUES ('+263770000002','buyer@example.com','Tendai Moyo') RETURNING id"))[0].id;
const sellers = [];
for (const [phone, email, name, shop, city] of [
  ['+263770000010', 'gadgets@example.com', 'Farai', 'Farai Gadgets', 'Harare'],
  ['+263770000011', 'mbare@example.com', 'Rudo', 'Mbare Fresh', 'Harare'],
  ['+263770000012', 'kwaz@example.com', 'Sipho', 'KoBulawayo Home', 'Bulawayo'],
]) {
  const id = (await q("INSERT INTO users(phone,email,name,role) VALUES ($1,$2,$3,'seller') RETURNING id", [phone, email, name]))[0].id;
  await q("INSERT INTO sellers(user_id,shop_name,kind,id_number,city,status,payout_account) VALUES ($1,$2,'individual','63-000000A00',$3,'approved',$4)", [id, shop, city, phone.replace('+263', '0')]);
  sellers.push(id);
}
fs.mkdirSync('public/demo', { recursive: true });
const art = (emoji, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="${bg}"/><text x="200" y="190" font-size="140" text-anchor="middle">${emoji}</text></svg>`;
const L = [
  [0, 'phones', 'Samsung Galaxy A16 128GB', 17900, 19900, 6, 'new', '📱', '#dbeafe'],
  [0, 'phones', 'Solar power bank 20000mAh', 2500, null, 25, 'new', '🔋', '#fef9c3'],
  [0, 'phones', 'Itel A70 (used, good condition)', 5500, null, 2, 'used', '📲', '#e0e7ff'],
  [0, 'phones', 'Bluetooth speaker', 1800, 2400, 10, 'new', '🔊', '#fce7f3'],
  [0, 'home', '5kVA inverter kit', 89000, null, 3, 'new', '⚡', '#fef3c7'],
  [1, 'groceries', 'Roller meal 10kg', 750, null, 40, 'new', '🌽', '#fef9c3'],
  [1, 'groceries', 'Cooking oil 2L', 450, 520, 60, 'new', '🫙', '#ecfccb'],
  [1, 'groceries', 'Rice 5kg', 650, null, 30, 'new', '🍚', '#f5f5f4'],
  [1, 'groceries', 'Fresh tomatoes (crate)', 1200, null, 8, 'new', '🍅', '#fee2e2'],
  [1, 'farm', 'Day-old broiler chicks x50', 4500, null, 12, 'new', '🐣', '#fef3c7'],
  [2, 'home', '2-plate electric stove', 3900, 4500, 7, 'new', '🍳', '#e7e5e4'],
  [2, 'home', 'Double bed base + mattress', 22000, null, 2, 'new', '🛏️', '#ede9fe'],
  [2, 'fashion', 'Men\'s leather shoes', 3500, null, 9, 'new', '👞', '#ffedd5'],
  [2, 'fashion', 'Shea body lotion 400ml', 600, null, 40, 'new', '🧴', '#fdf2f8'],
  [2, 'auto', 'Toyota brake pads (front)', 2800, null, 6, 'new', '🛞', '#e5e7eb'],
  [2, 'fashion', 'Wax-print dress', 2900, 3400, 5, 'new', '👗', '#dcfce7'],
];
for (const [i, [s, cat, title, price, was, stock, cond, emoji, bg]] of L.entries()) {
  fs.writeFileSync(`public/demo/${i}.svg`, art(emoji, bg));
  await q(`INSERT INTO listings(seller_id,category,title,description,price_cents,was_cents,stock,condition,city,images)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,(SELECT city FROM sellers WHERE user_id=$1),$9)`,
    [sellers[s], cat, title, `${title}. Sold by a verified LemmePlug seller. Ask in chat for more photos.`, price, was, stock, cond, [`/demo/${i}.svg`]]);
}
console.log('seeded. Admin +263770000001, buyer +263770000002, sellers +263770000010..12');
await pool.end();
