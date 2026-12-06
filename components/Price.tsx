import { usd, zig } from '@/lib/money';
export function Price({ cents, was, rate, big }: { cents: number; was?: number | null; rate: number; big?: boolean }) {
  return (
    <div>
      <span className="price" style={big ? { fontSize: 26 } : undefined}>{usd(cents)}</span>
      {was && was > cents ? <span className="was">{usd(was)}</span> : null}
      <div className="zig">≈ {zig(cents, rate)}</div>
    </div>
  );
}
