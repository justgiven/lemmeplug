import './globals.css';
import Link from 'next/link';
import { cookies } from 'next/headers';
import type { Metadata, Viewport } from 'next';
import { currentUser } from '@/lib/auth';
import { one } from '@/lib/db';

export const metadata: Metadata = {
  title: 'LemmePlug: buy and sell safely in Zimbabwe',
  description: 'Many sellers, one trusted checkout. Pay with EcoCash, InnBucks, OneMoney or card. Your money is held until your order arrives.',
  manifest: '/manifest.webmanifest',
};
export const viewport: Viewport = { themeColor: '#0b7a3b', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const jar = await cookies();
  const theme = user?.theme || jar.get('theme')?.value || 'light';
  const lowData = user?.low_data || jar.get('lowdata')?.value === '1';
  const cart = user ? await one<{ n: number }>('SELECT coalesce(sum(qty),0)::int n FROM cart_items WHERE user_id=$1', [user.id]) : null;
  return (
    <html lang="en" data-theme={theme} data-low-data={lowData ? 'true' : 'false'}>
      <body>
        <header className="top">
          <div className="bar">
            <Link href="/" className="logo">Lemme<b>Plug</b></Link>
            {user?.role === 'admin' && <Link className="pill" href="/admin">Admin</Link>}
            <Link className="pill" href={user ? '/seller' : '/sell'}>Sell</Link>
            <Link className="pill" href={user ? '/account' : '/login'}>{user ? (user.name || 'Account') : 'Sign in'}</Link>
          </div>
          <form className="searchform" action="/search" role="search">
            <input name="q" type="search" placeholder="Search phones, groceries, solar…" aria-label="Search" />
            <button>Search</button>
          </form>
        </header>
        <div className="flag" />
        <div className="app"><main>{children}</main></div>
        <nav className="tabs" aria-label="Main">
          <Link href="/"><span className="i">🏪</span>Shop</Link>
          <Link href="/saved"><span className="i">♡</span>Saved</Link>
          <Link href="/cart"><span className="i">🛒</span>Cart{cart && cart.n > 0 ? <span className="badge">{cart.n}</span> : null}</Link>
          <Link href="/orders"><span className="i">📦</span>Orders</Link>
          <Link href={user ? '/account' : '/login'}><span className="i">👤</span>Me</Link>
        </nav>
        <script dangerouslySetInnerHTML={{ __html: "if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{})" }} />
      </body>
    </html>
  );
}
