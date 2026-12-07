import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { sendMail } from '../src/smtp.js';
import { formatOrderMessage, notifyNewOrder } from '../src/notify.js';

const order = {
  id: 'AB12CD34',
  currency: 'SGD',
  total: 120.5,
  customer: { name: 'Jane', email: 'jane@example.com' },
  lines: [{ qty: 2, curated: true }, { qty: 1, curated: false }],
};

test('formats an order message', () => {
  const text = formatOrderMessage(order, 'https://example.com');
  assert.match(text, /#AB12CD34/);
  assert.match(text, /3 items · SGD 120.50/);
  assert.match(text, /1 line to order from external/);
  assert.match(text, /https:\/\/example.com\/admin\/orders/);
});

test('posts to the webhook, skips when unset, and never throws', async () => {
  let body;
  const ok = await notifyNewOrder(order, { webhookUrl: 'https://hook', fetchImpl: async (_u, o) => ((body = JSON.parse(o.body)), { ok: true }) });
  assert.equal(ok, true);
  assert.equal(body.text, body.content);
  assert.equal(await notifyNewOrder(order, {}), false);
  assert.equal(await notifyNewOrder(order, { webhookUrl: 'x', fetchImpl: async () => { throw new Error('down'); } }), false);
});

test('emails the order via notifyNewOrder', async () => {
  let mail;
  const ok = await notifyNewOrder({ ...order, customer: { ...order.customer, address: '1 Road' } }, {
    email: { host: 'smtp', to: 'a@b.c', user: 'me@x.y' },
    sendMailImpl: async (m) => { mail = m; },
  });
  assert.equal(ok, true);
  assert.equal(mail.from, 'me@x.y');
  assert.match(mail.subject, /#AB12CD34/);
  assert.match(mail.text, /1 Road/);
});

test('SMTP client speaks the protocol', async () => {
  const seen = [];
  const server = net.createServer((sock) => {
    sock.write('220 hi\r\n');
    let data = false;
    let buf = '';
    sock.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\r\n')) !== -1) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) { if (line === '.') { data = false; sock.write('250 ok\r\n'); } else seen.push(line); continue; }
        seen.push(line);
        if (line.startsWith('EHLO')) sock.write('250 hello\r\n');
        else if (line === 'DATA') { data = true; sock.write('354 go\r\n'); }
        else if (line === 'QUIT') sock.end('221 bye\r\n');
        else sock.write('250 ok\r\n');
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  await sendMail({ host: '127.0.0.1', port: server.address().port, from: 'Shop <s@x.y>', to: 'a@b.c, d@e.f', subject: 'Hi', text: 'Body' });
  server.close();
  assert.ok(seen.includes('MAIL FROM:<s@x.y>'));
  assert.ok(seen.includes('RCPT TO:<d@e.f>'));
  assert.ok(seen.some((l) => l.startsWith('Subject: ')));
});
