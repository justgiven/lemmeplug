'use client';
export function PrintButton() {
  return <button type="button" className="btn ghost sm" onClick={() => window.print()} style={{ marginTop: 8 }}>Print label</button>;
}
