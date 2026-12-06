'use client';
export function ShareButton({ title }: { title: string }) {
  return (
    <button className="btn ghost sm" type="button" onClick={() => {
      const url = location.href;
      if (navigator.share) navigator.share({ title, url }).catch(() => {});
      else window.open('https://wa.me/?text=' + encodeURIComponent(`${title} ${url}`), '_blank');
    }}>Share</button>
  );
}
