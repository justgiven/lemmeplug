/** Normalise a Zimbabwe (or international) number to E.164. 0771234567 -> +263771234567 */
export function normPhone(input: string): string | null {
  let s = (input || '').replace(/[\s\-()]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (/^0\d{9}$/.test(s)) s = '+263' + s.slice(1);
  if (/^263\d{9}$/.test(s)) s = '+' + s;
  if (/^7\d{8}$/.test(s)) s = '+263' + s;
  return /^\+\d{9,15}$/.test(s) ? s : null;
}
/** Paynow wants local format for mobile money: 0771234567 */
export function localZw(e164: string): string {
  return e164.startsWith('+263') ? '0' + e164.slice(4) : e164;
}
