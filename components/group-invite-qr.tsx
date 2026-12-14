'use client';

import {useEffect, useState} from 'react';
import Image from 'next/image';
import QRCode from 'qrcode';

export default function GroupInviteQr({url}: {url: string}) {
  const [result, setResult] = useState<{url: string; image: string | null}>();
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {width: 360, margin: 4, errorCorrectionLevel: 'M'}).then(
      image => { if (active) setResult({url, image}); },
      () => { if (active) setResult({url, image: null}); },
    );
    return () => { active = false; };
  }, [url]);

  if (result?.url !== url) return <p role="status">Generating QR code…</p>;
  if (!result.image) return <p role="status">QR code unavailable. Use the group invite link.</p>;
  return <Image src={result.image} alt="Scan to open the group invite" width={220} height={220} unoptimized/>;
}
