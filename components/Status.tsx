const L: Record<string, string> = { awaiting_payment: 'Awaiting payment', paid: 'Paid, to ship', shipped: 'Shipped', delivered: 'Delivered',
  completed: 'Completed', disputed: 'Disputed', refunded: 'Refunded', cancelled: 'Cancelled', held: 'Money held', released: 'Paid to seller',
  cod: 'Pay on delivery', none: '—', pending: 'Pending', approved: 'Approved', rejected: 'Rejected', suspended: 'Suspended', requested: 'Requested', open: 'Open' };
export const Status = ({ s }: { s: string }) => <span className={`status ${s}`}>{L[s] || s}</span>;
