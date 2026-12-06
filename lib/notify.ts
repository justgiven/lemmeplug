/**
 * Outbound messages: WhatsApp (Meta Cloud API) + email (SMTP), SMS fallback (Africa's Talking).
 * Every message is written to the notifications table first (deduplicated per event/channel/recipient),
 * then delivered. Failed rows are retried by /api/cron/notifications.
 * With no provider configured and DEV_MODE=true, messages are kept in the dev outbox (/dev/outbox).
 */
import nodemailer from 'nodemailer';
import { q, one } from './db';

export type Channel = 'whatsapp' | 'email' | 'sms';
export type Msg = {
  event: string; userId?: string | null; orderId?: string | null; checkoutId?: string | null;
  channel: Channel; to: string; subject?: string; body: string;
  /** WhatsApp template name + ordered body parameters, used when a template is configured. */
  template?: { name?: string; params: string[] };
};

const dev = () => process.env.DEV_MODE === 'true';
const waReady = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
const mailReady = () => !!process.env.SMTP_HOST;
const smsReady = () => !!(process.env.AT_USERNAME && process.env.AT_API_KEY);

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
function mailer() {
  if (!transport) transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transport;
}

async function sendWhatsApp(to: string, body: string, template?: Msg['template']): Promise<string> {
  const v = process.env.WHATSAPP_API_VERSION || 'v23.0';
  const payload: any = { messaging_product: 'whatsapp', to: to.replace('+', '') };
  if (template?.name) {
    payload.type = 'template';
    payload.template = {
      name: template.name, language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
      components: [{ type: 'body', parameters: template.params.map(text => ({ type: 'text', text })) }],
    };
  } else {
    payload.type = 'text';
    payload.text = { body };
  }
  const res = await fetch(`https://graph.facebook.com/${v}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST', headers: { authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j?.error?.message || `WhatsApp HTTP ${res.status}`);
  return 'whatsapp-cloud';
}

async function sendEmail(to: string, subject: string, body: string): Promise<string> {
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto">
    <div style="background:#0b7a3b;color:#fff;padding:14px 18px;font-weight:800;font-size:20px">Lemme<span style="color:#ffcf1f">Plug</span></div>
    <pre style="white-space:pre-wrap;font:15px/1.5 system-ui,sans-serif;padding:18px;margin:0">${body.replace(/[<&>]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]!))}</pre></div>`;
  await mailer().sendMail({ from: process.env.MAIL_FROM, to, subject, text: body, html });
  return 'smtp';
}

async function sendSms(to: string, body: string): Promise<string> {
  const form = new URLSearchParams({ username: process.env.AT_USERNAME!, to, message: body.slice(0, 459) });
  if (process.env.AT_SENDER_ID) form.set('from', process.env.AT_SENDER_ID);
  const res = await fetch('https://api.africastalking.com/version1/messaging', {
    method: 'POST', headers: { apiKey: process.env.AT_API_KEY!, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  if (!res.ok) throw new Error(`SMS HTTP ${res.status}`);
  return 'africastalking';
}

async function deliver(id: number, m: Msg): Promise<boolean> {
  const ready = m.channel === 'whatsapp' ? waReady() : m.channel === 'email' ? mailReady() : smsReady();
  try {
    let provider: string;
    if (!ready) {
      if (!dev()) {
        await q("UPDATE notifications SET status='skipped', error='provider not configured', attempts=attempts+1 WHERE id=$1", [id]);
        return false;
      }
      provider = 'dev-outbox';
      console.log(`[notify:${m.channel}] -> ${m.to}\n${m.subject ? m.subject + '\n' : ''}${m.body}\n`);
    } else if (m.channel === 'whatsapp') provider = await sendWhatsApp(m.to, m.body, m.template);
    else if (m.channel === 'email') provider = await sendEmail(m.to, m.subject || 'LemmePlug', m.body);
    else provider = await sendSms(m.to, m.body);
    await q("UPDATE notifications SET status='sent', provider=$2, sent_at=now(), attempts=attempts+1, error=null WHERE id=$1", [id, provider]);
    return true;
  } catch (e: any) {
    await q("UPDATE notifications SET status='failed', error=$2, attempts=attempts+1 WHERE id=$1", [id, String(e?.message || e).slice(0, 500)]);
    return false;
  }
}

/** Queue + send one message. Duplicate (same event/channel/to/order/checkout) is ignored, so retries are safe. */
export async function send(m: Msg): Promise<boolean> {
  const row = await one<{ id: number }>(
    `INSERT INTO notifications(user_id, order_id, checkout_id, event, channel, to_addr, subject, body)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id`,
    [m.userId ?? null, m.orderId ?? null, m.checkoutId ?? null, m.event, m.channel, m.to, m.subject ?? null, m.body]);
  if (!row) return true;
  return deliver(row.id, m);
}

/**
 * Send to a person on WhatsApp AND email (brief requirement), falling back to SMS when WhatsApp fails.
 */
export async function sendBoth(p: {
  event: string; userId: string; orderId?: string | null; checkoutId?: string | null;
  phone: string | null; email: string | null; waOptIn: boolean; emailOptIn: boolean;
  subject: string; body: string; template?: Msg['template'];
}) {
  const base = { event: p.event, userId: p.userId, orderId: p.orderId, checkoutId: p.checkoutId, body: p.body };
  const jobs: Promise<unknown>[] = [];
  if (p.phone) {
    jobs.push((async () => {
      const ok = p.waOptIn && await send({ ...base, channel: 'whatsapp', to: p.phone!, template: p.template });
      if (!ok) await send({ ...base, channel: 'sms', to: p.phone! });
    })());
  }
  if (p.email && p.emailOptIn) jobs.push(send({ ...base, channel: 'email', to: p.email, subject: p.subject }));
  await Promise.allSettled(jobs);
}

/** Retry failed messages (called from cron). WhatsApp failures beyond 3 attempts fall back to SMS. */
export async function retryFailed(): Promise<number> {
  const rows = await q<any>(
    "SELECT * FROM notifications WHERE status='failed' AND attempts < 5 AND created_at > now() - interval '2 days' ORDER BY id LIMIT 50");
  let n = 0;
  for (const r of rows) {
    const m: Msg = { event: r.event, userId: r.user_id, orderId: r.order_id, checkoutId: r.checkout_id, channel: r.channel, to: r.to_addr, subject: r.subject, body: r.body };
    if (await deliver(r.id, m)) n++;
    else if (r.channel === 'whatsapp' && r.attempts + 1 >= 3) await send({ ...m, channel: 'sms' });
  }
  return n;
}
