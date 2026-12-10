import {createHmac, timingSafeEqual} from 'node:crypto';
import {adminClient} from '@/lib/supabase';

export type RegistrationCheckout = {key: string; orderId: string; amount: number};
type RazorpayPayment = {id: string; order_id: string; status: string; amount: number; currency: string};

export function registrationFeePaise() {
  const fee = Number(process.env.REGISTRATION_FEE_PAISE);
  return Number.isSafeInteger(fee) && fee >= 100 && fee <= 2147483647 ? fee : null;
}

export function razorpaySignatureMatches(payload: string, signature: string, secret: string) {
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(payload).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

function credentials() {
  const key = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key || !secret) throw new Error('Payment gateway credentials are missing.');
  return {key, secret};
}

async function razorpay<T>(path: string, body?: object): Promise<T> {
  const {key, secret} = credentials();
  const response = await fetch('https://api.razorpay.com/v1' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('Razorpay request failed.');
  return response.json() as Promise<T>;
}

export async function confirmRegistrationPayment(payment: RazorpayPayment) {
  if (payment.status !== 'captured' || payment.currency !== 'INR') return null;
  const {data, error} = await adminClient().rpc('confirm_paid_registration', {
    gateway_order: payment.order_id, gateway_payment: payment.id, gateway_amount: payment.amount,
  });
  if (error || !data) throw error ?? new Error('Could not confirm registration.');
  return String(data);
}

export async function verifyCheckoutPayment(orderId: string, paymentId: string, signature: string, owner: string) {
  if (!razorpaySignatureMatches(orderId + '|' + paymentId, signature, credentials().secret)) return null;
  const client = adminClient();
  const lookup = await client.from('registration_payments').select('teams!inner(owner)')
    .eq('order_id', orderId).eq('teams.owner', owner).maybeSingle();
  if (lookup.error) throw lookup.error;
  if (!lookup.data) return null;
  const payment = await razorpay<RazorpayPayment>('/payments/' + encodeURIComponent(paymentId));
  return payment.order_id === orderId && payment.id === paymentId ? confirmRegistrationPayment(payment) : null;
}

export async function prepareRegistrationCheckout(teamId: string): Promise<
  {checkout: RegistrationCheckout} | {teamId: string} | {processing: true}
> {
  const {key} = credentials();
  const payments = adminClient().from('registration_payments');
  const lookup = await payments.select('amount_paise,order_id,payment_id').eq('team_id', teamId).single();
  if (lookup.error) throw lookup.error;
  const pending = lookup.data;
  if (pending.payment_id) return {teamId};

  if (pending.order_id) {
    const {items} = await razorpay<{items: RazorpayPayment[]}>('/orders/' + encodeURIComponent(pending.order_id) + '/payments');
    const captured = items.find(payment => payment.status === 'captured' && payment.order_id === pending.order_id);
    if (captured && await confirmRegistrationPayment(captured)) return {teamId};
    if (items.some(payment => payment.status === 'authorized')) return {processing: true};
    return {checkout: {key, orderId: pending.order_id, amount: pending.amount_paise}};
  }

  const now = new Date();
  const lease = new Date(now.getTime() + 45000).toISOString();
  const claim = await payments.update({order_claim_until: lease}).eq('team_id', teamId).is('order_id', null)
    .or('order_claim_until.is.null,order_claim_until.lt.' + now.toISOString()).select('team_id').maybeSingle();
  if (claim.error) throw claim.error;
  if (!claim.data) return {processing: true};
  try {
    const order = await razorpay<{id: string}>('/orders', {
      amount: pending.amount_paise, currency: 'INR', receipt: teamId,
    });
    const saved = await payments.update({order_id: order.id, order_claim_until: null})
      .eq('team_id', teamId).eq('order_claim_until', lease).is('order_id', null).select('order_id').maybeSingle();
    if (saved.error) throw saved.error;
    if (!saved.data) return {processing: true};
    return {checkout: {key, orderId: saved.data.order_id, amount: pending.amount_paise}};
  } finally {
    await payments.update({order_claim_until: null}).eq('team_id', teamId).eq('order_claim_until', lease);
  }
}
