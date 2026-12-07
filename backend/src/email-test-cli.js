import './env.js';
import { sendMail } from './smtp.js';

// Sends one test email with the same SMTP settings the server uses: npm run email:test
const config = {
  host: process.env.SMTP_HOST || '',
  port: Number(process.env.SMTP_PORT) || 587,
  user: process.env.SMTP_USER || '',
  pass: process.env.SMTP_PASS || '',
  from: process.env.NOTIFY_EMAIL_FROM || process.env.SMTP_USER || '',
  to: process.env.NOTIFY_EMAIL_TO || '',
};

console.log('SMTP settings:');
for (const [key, value] of Object.entries(config)) {
  console.log(`  ${key.padEnd(5)} ${key === 'pass' ? (value ? `set (${value.length} chars)` : 'MISSING') : value || 'MISSING'}`);
}
if (!config.host || !config.to) {
  console.error('\nSMTP_HOST and NOTIFY_EMAIL_TO are required.');
  process.exit(1);
}

try {
  await sendMail({ ...config, subject: 'Mason Rouge test email', text: `Test sent ${new Date().toISOString()}. Order emails are working.` });
  console.log(`\n✅ Sent to ${config.to}. Check the inbox and spam folder.`);
} catch (error) {
  console.error(`\n❌ ${error.message}`);
  const hints = [
    [/timeout|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH/i, 'The SMTP port is blocked or unreachable from this machine (firewall, VPN, or hosting provider). Try SMTP_PORT=465, or another network.'],
    [/535|534|auth/i, 'Login rejected. For Gmail, SMTP_PASS must be a 16-character app password (2-Step Verification must be on), not your normal password.'],
    [/ENOTFOUND/i, 'SMTP_HOST cannot be resolved; check for typos.'],
    [/STARTTLS/i, 'This server needs SMTP_PORT=465 (implicit TLS) or does not support encryption.'],
    [/55\d/, 'The sender or recipient address was rejected; check NOTIFY_EMAIL_FROM and NOTIFY_EMAIL_TO.'],
  ];
  const hint = hints.find(([pattern]) => pattern.test(error.message));
  if (hint) console.error(`   Hint: ${hint[1]}`);
  process.exit(1);
}
