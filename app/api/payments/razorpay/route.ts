import {z} from 'zod';
import {adminClient} from '@/lib/supabase';
import {confirmRegistrationPayment, razorpaySignatureMatches} from '@/lib/registration-payment';
import {deliverRegistrationConfirmation} from '@/lib/registration-confirmation';

const capturedEvent = z.object({
  payload: z.object({payment: z.object({entity: z.object({
    id: z.string(), order_id: z.string(), amount: z.number().int().positive(),
    status: z.literal('captured'), currency: z.literal('INR'),
  })})}),
});

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return new Response('Webhook unavailable', {status: 503});
  const raw = await request.text();
  if (!razorpaySignatureMatches(raw, request.headers.get('x-razorpay-signature') ?? '', secret)) {
    return new Response('Invalid signature', {status: 401});
  }

  let event;
  try {event = JSON.parse(raw);} catch {return new Response('Invalid payload', {status: 400});}
  if (event?.event !== 'payment.captured') return new Response(null, {status: 204});
  const parsed = capturedEvent.safeParse(event);
  if (!parsed.success) return new Response('Invalid payment', {status: 400});
  const payment = parsed.data.payload.payment.entity;
  try {
    const order = await adminClient().from('registration_payments').select('team_id')
      .eq('order_id', payment.order_id).maybeSingle();
    if (order.error) throw order.error;
    if (!order.data) return new Response(null, {status: 204});
    const teamId = await confirmRegistrationPayment(payment);
    if (teamId && !await deliverRegistrationConfirmation(teamId)) {
      return new Response('Confirmation delivery pending', {status: 503});
    }
    return new Response(null, {status: 204});
  } catch (error) {
    console.error('Registration webhook processing failed', error);
    return new Response('Please retry', {status: 500});
  }
}
