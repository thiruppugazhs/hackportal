import {authorize} from '@/lib/supabase';
import {recordActivity} from '@/lib/activity';
import {loadOverallReport, parseReportRange} from '@/lib/overall-report';
import {generateOverallReportPdf} from '@/lib/overall-report-pdf';

function csvEscape(value: string | number) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}

export async function GET(request: Request) {
  const {client, profile, user} = await authorize('admin');
  if (profile.must_change_password) return Response.redirect(new URL('/reset-password', request.url));

  const params = new URL(request.url).searchParams;
  const range = parseReportRange(params.get('start') ?? '', params.get('end') ?? '');
  const format = params.get('format') ?? 'pdf';
  if (!range || !['pdf', 'csv', 'json'].includes(format)) {
    return new Response('Choose a valid start and end date and select PDF, CSV, or JSON.', {status: 400});
  }

  try {
    const report = await loadOverallReport(client, range);
    if (format === 'json') {
      return Response.json(report, {headers: {'Cache-Control': 'private, no-store'}});
    }

    const filename = `hackportal-report-${range.start}-to-${range.end}.${format}`;
    const headers = {'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'private, no-store'};

    let body: BodyInit;
    if (format === 'pdf') {
      body = new Uint8Array(await generateOverallReportPdf(report));
    } else {
      const summaryRows: (string | number)[][] = [
        ['Start date (IST)', 'End date (IST)', 'Generated at (UTC)', 'Category', 'Metric', 'Value'],
        ...report.groups.flatMap((group) =>
          group.metrics.map((metric) => [
            range.start,
            range.end,
            report.generatedAt,
            group.label,
            metric.label,
            metric.value,
          ]),
        ),
      ];
      const trendRows: (string | number)[][] = [
        [],
        [
          report.granularity === 'week' ? 'Week start (IST)' : 'Date (IST)',
          'Verified accounts',
          'Registrations',
          'Payments captured',
          'Revenue (INR)',
          'Teams checked in',
          'Submissions',
          'Evaluations',
          'Activity logs',
        ],
        ...report.dailySeries.map((day) => [
          day.date,
          day.accounts,
          day.registrations,
          day.payments,
          day.revenueRupees.toFixed(2),
          day.checkIns,
          day.submissions,
          day.evaluations,
          day.activity,
        ]),
      ];
      body = [...summaryRows, ...trendRows]
        .map((row) => row.map(csvEscape).join(','))
        .join('\r\n');
    }

    await recordActivity(user.id, 'export_downloaded', {
      kind: 'overall_report',
      target: `${range.start} to ${range.end}`,
      field: format,
    });
    return new Response(body, {
      headers: {...headers, 'Content-Type': format === 'pdf' ? 'application/pdf' : 'text/csv; charset=utf-8'},
    });
  } catch (error) {
    console.error('Could not generate overall report', error);
    return new Response('The report could not be generated. Try again shortly.', {status: 500});
  }
}
