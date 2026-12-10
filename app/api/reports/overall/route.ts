import {authorize} from '@/lib/supabase';
import {recordActivity} from '@/lib/activity';
import {loadOverallReport, parseReportRange} from '@/lib/overall-report';
import {generateOverallReportPdf} from '@/lib/overall-report-pdf';

export async function GET(request: Request) {
  const {client, profile, user} = await authorize('admin');
  if (profile.must_change_password) return Response.redirect(new URL('/reset-password', request.url));

  const params = new URL(request.url).searchParams;
  const range = parseReportRange(params.get('start') ?? '', params.get('end') ?? '');
  const format = params.get('format') ?? 'pdf';
  if (!range || (format !== 'pdf' && format !== 'csv')) {
    return new Response('Choose a valid start and end date and select PDF or CSV.', {status: 400});
  }

  try {
    const report = await loadOverallReport(client, range);
    const filename = `hackportal-report-${range.start}-to-${range.end}.${format}`;
    const headers = {'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'private, no-store'};
    const body = format === 'pdf' ? Buffer.from(await generateOverallReportPdf(report)) : [
      ['Start date (IST)', 'End date (IST)', 'Generated at (UTC)', 'Category', 'Metric', 'Value'],
      ...report.groups.flatMap(group => group.metrics.map(metric => [range.start, range.end, report.generatedAt, group.label, metric.label, metric.value])),
    ].map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',')).join('\r\n');

    await recordActivity(user.id, 'export_downloaded', {kind: 'overall_report', target: `${range.start} to ${range.end}`, field: format});
    return new Response(body, {headers: {...headers, 'Content-Type': format === 'pdf' ? 'application/pdf' : 'text/csv; charset=utf-8'}});
  } catch (error) {
    console.error('Could not generate overall report', error);
    return new Response('The report could not be generated. Try again shortly.', {status: 500});
  }
}
