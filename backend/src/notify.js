import { sendMail } from './smtp.js';

// Sends a "new order" alert to a chat webhook (Slack, Discord, Teams-compatible incoming webhooks).
export function formatOrderMessage(order, siteUrl = '') {
  const items = order.lines.reduce((sum, line) => sum + line.qty, 0);
  const external = order.lines.filter((line) => line.curated).length;
  const lines = [
    `🛍️ New ${order.paymentStatus === 'manual' ? 'order (payment to collect manually)' : 'paid order'} #${order.id}`,
    `${order.customer.name} <${order.customer.email}>`,
    `${items} item${items === 1 ? '' : 's'} · ${order.currency} ${Number(order.total).toFixed(2)}`,
    external ? `${external} line${external === 1 ? '' : 's'} to order from external retailers` : 'In-house stock: pick and pack',
  ];
  if (siteUrl) lines.push(`${siteUrl}/admin/orders`);
  return lines.join('\n');
}

export async function notifyNewOrder(order, { webhookUrl, siteUrl, fetchImpl = fetch, email, sendMailImpl = sendMail } = {}) {
  const results = await Promise.all([
    postWebhook(order, { webhookUrl, siteUrl, fetchImpl }),
    emailOrder(order, { siteUrl, email, sendMailImpl }),
  ]);
  return results.some(Boolean);
}

async function emailOrder(order, { siteUrl, email, sendMailImpl }) {
  if (!email?.host || !email.to) return false;
  try {
    await sendMailImpl({
      ...email,
      from: email.from || email.user,
      subject: `New order #${order.id} — ${order.currency} ${Number(order.total).toFixed(2)}`,
      text: `${formatOrderMessage(order, siteUrl)}\n\nShip to: ${order.customer.address}\n`,
    });
    return true;
  } catch (error) {
    console.warn(`Order email failed for #${order.id}: ${error.message}`);
    return false;
  }
}

async function postWebhook(order, { webhookUrl, siteUrl, fetchImpl }) {
  if (!webhookUrl) return false;
  const text = formatOrderMessage(order, siteUrl);
  try {
    const res = await fetchImpl(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // `text` for Slack/Teams, `content` for Discord.
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return true;
  } catch (error) {
    console.warn(`Order notification failed for #${order.id}: ${error.message}`);
    return false;
  }
}
