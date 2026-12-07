import net from 'node:net';
import tls from 'node:tls';

// Minimal zero-dependency SMTP client: implicit TLS (port 465) or STARTTLS, AUTH PLAIN, one plain-text message.
function connect({ host, port, secure }) {
  return new Promise((resolve, reject) => {
    const socket = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    socket.setTimeout(15_000, () => socket.destroy(new Error('SMTP timeout')));
    socket.once('error', reject);
    socket.once(secure ? 'secureConnect' : 'connect', () => resolve(socket));
  });
}

function reader(initial) {
  let socket = initial;
  let buffer = '';
  let waiting = null;
  const pending = [];
  const onData = (chunk) => {
    buffer += chunk.toString('utf8');
    for (;;) {
      const lines = buffer.split('\r\n');
      const end = lines.findIndex((line, i) => i < lines.length - 1 && /^\d{3} /.test(line));
      if (end === -1) return;
      const reply = lines.slice(0, end + 1);
      buffer = lines.slice(end + 1).join('\r\n');
      const item = { code: Number(reply[end].slice(0, 3)), lines: reply };
      if (waiting) { const w = waiting; waiting = null; w.resolve(item); } else pending.push(item);
    }
  };
  const onFail = (err) => { if (waiting) { const w = waiting; waiting = null; w.reject(err); } };
  const attach = (s) => {
    // Stop reading the raw socket after STARTTLS; the TLS wrapper owns its data events.
    socket?.off('data', onData);
    socket = s; s.on('data', onData); s.on('error', onFail); s.on('close', () => onFail(new Error('SMTP connection closed'))); };
  attach(initial);
  return {
    get socket() { return socket; },
    attach,
    next: () => (pending.length ? Promise.resolve(pending.shift()) : new Promise((resolve, reject) => { waiting = { resolve, reject }; })),
  };
}

const clean = (value) => String(value).replace(/[\r\n]+/g, ' ');
const address = (value) => (String(value).match(/<([^>]+)>/)?.[1] || String(value)).trim();

export async function sendMail({ host, port = 587, user, pass, from, to, subject, text }) {
  const recipients = (Array.isArray(to) ? to : String(to).split(',')).map((item) => item.trim()).filter(Boolean);
  if (!host || !from || !recipients.length) throw new Error('SMTP host, from and to are required');

  const io = reader(await connect({ host, port, secure: port === 465 }));
  const send = (line) => io.socket.write(`${line}\r\n`);
  const expect = async (...codes) => {
    const reply = await io.next();
    if (!codes.includes(reply.code)) throw new Error(`SMTP ${reply.lines.at(-1)}`);
    return reply;
  };
  const command = (line, ...codes) => { send(line); return expect(...codes); };

  try {
    await expect(220);
    let caps = await command('EHLO masonrouge.local', 250);
    if (port !== 465 && caps.lines.some((l) => /STARTTLS/i.test(l))) {
      await command('STARTTLS', 220);
      const upgraded = tls.connect({ socket: io.socket, servername: host });
      await new Promise((resolve, reject) => { upgraded.once('secureConnect', resolve); upgraded.once('error', reject); });
      io.attach(upgraded);
      caps = await command('EHLO masonrouge.local', 250);
    } else if (user && port !== 465) {
      throw new Error('SMTP server does not offer STARTTLS; refusing to send credentials unencrypted');
    }
    if (user) await command(`AUTH PLAIN ${Buffer.from(`\0${user}\0${pass}`).toString('base64')}`, 235);

    await command(`MAIL FROM:<${address(from)}>`, 250);
    for (const rcpt of recipients) await command(`RCPT TO:<${address(rcpt)}>`, 250, 251);
    await command('DATA', 354);
    const headers = [
      `From: ${clean(from)}`,
      `To: ${recipients.map(clean).join(', ')}`,
      `Subject: =?UTF-8?B?${Buffer.from(clean(subject)).toString('base64')}?=`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
    ];
    const body = Buffer.from(text, 'utf8').toString('base64').match(/.{1,76}/g).join('\r\n');
    await command(`${headers.join('\r\n')}\r\n\r\n${body}\r\n.`, 250);
    await command('QUIT', 221).catch(() => {});
  } finally {
    io.socket.end();
  }
}
