import {z} from 'zod';
import {
  completeRegistrationCheckout,
  registrationPaymentSession,
  verifyCheckoutPayment,
} from '@/lib/registration-payment';

const checkoutPayment = z.object({
  razorpay_order_id: z.string().regex(/^order_[a-zA-Z0-9]+$/),
  razorpay_payment_id: z.string().regex(/^pay_[a-zA-Z0-9]+$/),
  razorpay_signature: z.string().regex(/^[a-fA-F0-9]{64}$/),
});

export async function POST(request: Request) {
  try {
    const session = await registrationPaymentSession();
    if (!session) return Response.json({error: 'Sign in as a participant to verify payment.'}, {status: 401});

    const parsed = checkoutPayment.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({error: 'Invalid payment details.'}, {status: 400});

    const payment = parsed.data;
    const result = await verifyCheckoutPayment(
      payment.razorpay_order_id, payment.razorpay_payment_id, payment.razorpay_signature, session.id,
    );
    if (!result) return Response.json({error: 'Payment verification failed. Use Resume payment to check its status.'}, {status: 400});
    if ('pending' in result) {
      return Response.json({error: 'Payment is being processed. Use Resume payment to check its status.'}, {status: 409});
    }
    await completeRegistrationCheckout(result.teamId);
    return Response.json({success: true});
  } catch (error) {
    console.error('Could not confirm registration payment', error);
    return Response.json({error: 'Unable to verify payment. Use Resume payment to check its status.'}, {status: 500});
  }
}
