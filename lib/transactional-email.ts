type EmailAttachment = {
  name: string;
  content: string;
};

type TransactionalEmail = {
  email: string;
  subject: string;
  textContent: string;
  htmlContent?: string;
  tag?: string;
  idempotencyKey?: string;
  attachments?: EmailAttachment[];
};

export function emailConfigured() {
  return Boolean(process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL);
}

export async function sendTransactionalEmail(message: TransactionalEmail): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const sender = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !sender) return false;

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json'},
      body: JSON.stringify({
        sender: {name: process.env.BREVO_SENDER_NAME || 'Hackportal', email: sender},
        to: [{email: message.email}],
        subject: message.subject,
        textContent: message.textContent,
        htmlContent: message.htmlContent,
        attachment: message.attachments?.length ? message.attachments : undefined,
        tags: message.tag ? [message.tag] : undefined,
        headers: message.idempotencyKey ? {IdempotencyKey: message.idempotencyKey} : undefined,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return true;
    if (message.idempotencyKey && response.status === 400) {
      const error = await response.json();
      return error.code === 'duplicate_parameter' && /idempotency key/i.test(error.message);
    }
  } catch {
    // The caller can retry a failed or timed-out delivery.
  }
  return false;
}
