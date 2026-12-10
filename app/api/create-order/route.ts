import {
  completeRegistrationCheckout,
  prepareRegistrationCheckout,
  registrationPaymentSession,
} from '@/lib/registration-payment';

export async function POST() {
  try {
    const session = await registrationPaymentSession();
    if (!session) return Response.json({error: 'Sign in as a participant to pay.'}, {status: 401});

    const team = await session.client.from('teams').select('id,status').eq('owner', session.id).maybeSingle();
    if (team.error) throw team.error;
    if (!team.data || !['awaiting_payment', 'approved'].includes(team.data.status)) {
      return Response.json({error: 'No pending registration was found.'}, {status: 404});
    }
    const result = await prepareRegistrationCheckout(team.data.id);
    if ('invalidAmount' in result) {
      return Response.json({error: 'Registration payment must be at least ₹1.'}, {status: 400});
    }
    if ('processing' in result) {
      return Response.json({error: 'Payment is being processed. Try again in a moment.'}, {status: 409});
    }
    if ('teamId' in result) {
      await completeRegistrationCheckout(result.teamId);
      return Response.json({paid: true});
    }
    return Response.json(result.checkout);
  } catch (error) {
    console.error('Could not prepare registration checkout', error);
    return Response.json({error: 'Unable to open payment checkout. Please try again.'}, {status: 500});
  }
}
