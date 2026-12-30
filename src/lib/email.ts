// Email goes out only once the workspace has a sender set up.
export const emailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.AUTH_EMAIL_FROM)

export async function sendEmail(message: { to: string; subject: string; text: string }) {
  if (!emailReady()) throw new Error('Email unavailable')
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.AUTH_EMAIL_FROM, ...message }),
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error('Email delivery unavailable')
}
