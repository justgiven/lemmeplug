'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
export function Poller({ refId }: { refId: string }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(async () => {
      const r = await fetch(`/api/pay/status?ref=${encodeURIComponent(refId)}`).then(r => r.json()).catch(() => null);
      if (r && r.status !== 'pending') router.refresh();
    }, 4000);
    return () => clearInterval(t);
  }, [refId, router]);
  return <p className="mute">⏳ This page updates by itself.</p>;
}
