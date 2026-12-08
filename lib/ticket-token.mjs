import {createHmac,timingSafeEqual} from 'node:crypto';

const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_RE=/^HACK-?(\d{1,8})$/i;

export function ticketSecret(){
  const secret=process.env.TICKET_HMAC_KEY||process.env.OTP_HMAC_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!secret) throw new Error('Ticket signing configuration missing');
  return secret;
}

export function signTicketPayload(teamId,secret=ticketSecret()){
  const id=String(teamId).trim().toLowerCase();
  const sig=createHmac('sha256',secret).update('hackportal-ticket-v1:'+id).digest('hex').slice(0,20);
  return `HP1:${id}:${sig}`;
}

export function parseTicketInput(raw,secret=ticketSecret()){
  const text=String(raw||'').trim();
  if(!text) return {ok:false,error:'Scan a valid event ticket QR code or enter a registration ID.'};

  if(text.startsWith('HP1:')){
    const parts=text.split(':');
    if(parts.length!==3||!UUID_RE.test(parts[1])||!/^[0-9a-f]{20}$/i.test(parts[2])){
      return {ok:false,error:'Invalid event ticket QR code.'};
    }
    const id=parts[1].toLowerCase();
    const expected=createHmac('sha256',secret).update('hackportal-ticket-v1:'+id).digest('hex').slice(0,20);
    const actualBuf=Buffer.from(parts[2].toLowerCase(),'utf8');
    const expectedBuf=Buffer.from(expected,'utf8');
    if(actualBuf.length!==expectedBuf.length||!timingSafeEqual(actualBuf,expectedBuf)){
      return {ok:false,error:'This ticket QR code could not be verified.'};
    }
    return {ok:true,kind:'team_id',teamId:id};
  }

  const codeMatch=text.match(CODE_RE);
  if(codeMatch){
    return {ok:true,kind:'team_number',number:Number(codeMatch[1])};
  }

  if(UUID_RE.test(text)){
    return {ok:true,kind:'team_id',teamId:text.toLowerCase()};
  }

  return {ok:false,error:'Unrecognized QR code or registration ID. Scan a Hackportal event ticket or enter HACK-0001.'};
}
