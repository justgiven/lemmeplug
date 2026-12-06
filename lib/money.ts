export function usd(cents: number): string {
  return '$' + (cents / 100).toFixed(2);
}
/** ZiG shown at the official rate for information only; USD is the price of record. */
export function zig(cents: number, rate: number): string {
  return 'ZiG ' + Math.round((cents / 100) * rate).toLocaleString('en-US');
}
export function commission(itemsCents: number, bps: number): number {
  return Math.round((itemsCents * bps) / 10000);
}
/** Delivery price per method. Guesses until courier contracts exist; editable in admin settings. */
export const DELIVERY_DEFAULTS = { own: 300, courier: 500, pickup: 200 } as const;
export type DeliveryMethod = keyof typeof DELIVERY_DEFAULTS;
