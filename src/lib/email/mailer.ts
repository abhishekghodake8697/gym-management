import nodemailer from 'nodemailer';

if (typeof window !== 'undefined') {
  throw new Error('mailer module must only run on the server.');
}

export class EmailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailConfigError';
  }
}

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

function getSmtpConfig(): SmtpConfig {
  const host = process.env.SMTP_HOST?.trim();
  const portRaw = process.env.SMTP_PORT?.trim() || '587';
  const secureRaw = process.env.SMTP_SECURE?.trim().toLowerCase();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM?.trim() || user;

  if (!host || !user || !pass || !from) {
    throw new EmailConfigError(
      'SMTP email settings are incomplete. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM.'
    );
  }

  const port = Number(portRaw);
  if (!Number.isInteger(port) || port <= 0) {
    throw new EmailConfigError('SMTP_PORT must be a valid port number.');
  }

  const secure =
    secureRaw === 'true' ? true : secureRaw === 'false' ? false : port === 465;

  return { host, port, secure, user, pass, from };
}

export function getConfiguredTestEmail(): string | null {
  const user = process.env.SMTP_USER?.trim();
  return user && user.includes('@') ? user : null;
}

export async function sendReminderEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ messageId: string }> {
  const config = getSmtpConfig();

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });

  const info = await transporter.sendMail({
    from: config.from,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
  });

  return { messageId: info.messageId };
}
