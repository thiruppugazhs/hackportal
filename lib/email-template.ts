const escapeHtml=(text:string)=>text.replace(/[&<>"']/g,char=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
}[char]??char));

export function renderEmail({title,intro,label,value,footer}:{
  title:string;
  intro:string;
  label:string;
  value:string;
  footer:string;
}) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f5f5f2;color:#1b201e;font-family:Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f2">
    <tr><td align="center" style="padding:24px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e6e6e1;border-radius:16px">
        <tr><td style="padding:18px 28px;background:#ffc107;color:#201800;border-radius:16px 16px 0 0;font-size:17px;font-weight:bold">Hackportal</td></tr>
        <tr><td style="padding:28px">
          <h1 style="margin:0 0 12px;font-size:26px;line-height:1.2;color:#1b201e">${escapeHtml(title)}</h1>
          <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#454b47;white-space:pre-line">${escapeHtml(intro).replaceAll('\n','<br>')}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff7da;border:1px solid #eed68c;border-radius:10px">
            <tr><td align="center" style="padding:15px;color:#463200">
              <div style="font-size:13px">${escapeHtml(label)}</div>
              <div style="margin-top:8px;font-family:Consolas,monospace;font-size:26px;letter-spacing:3px;font-weight:bold">${escapeHtml(value)}</div>
            </td></tr>
          </table>
          <p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#5c625c">${escapeHtml(footer).replaceAll('\n','<br>')}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}
