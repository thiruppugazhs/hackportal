import {PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB} from 'pdf-lib';
import type {OverallReport} from '@/lib/overall-report';

function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return rgb(r, g, b);
}

// Keep all text strictly WinAnsi-safe for StandardFonts.Helvetica.
function safeText(input: string): string {
  return String(input)
    .replaceAll('\u2013', '-')
    .replaceAll('\u2014', '-')
    .replaceAll('\u00b7', '|')
    .replaceAll('\u20b9', 'INR ')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function truncateText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const clean = safeText(text);
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let out = clean;
  while (out.length > 3 && font.widthOfTextAtSize(out + '...', size) > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + '...';
}

function drawCardShell(
  page: PDFPage,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: RGB,
) {
  page.drawRectangle({
    x,
    y,
    width: w,
    height: h,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.88, 0.90, 0.94),
    borderWidth: 0.75,
  });
  page.drawRectangle({x, y: y + h - 4, width: w, height: 4, color: accent});
}

export async function generateOverallReportPdf(report: OverallReport) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Hackportal overall activity report');
  pdf.setAuthor('Hackportal');
  const [regular, bold] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica),
    pdf.embedFont(StandardFonts.HelveticaBold),
  ]);

  const ink = hexToRgb('#141c2f');
  const muted = hexToRgb('#5a667d');
  const lightLine = hexToRgb('#e5e9f2');
  const softBg = hexToRgb('#f6f8fc');
  const white = rgb(1, 1, 1);

  const indigo = hexToRgb('#6366f1');
  const violet = hexToRgb('#8b5cf6');
  const emerald = hexToRgb('#10b981');
  const cyan = hexToRgb('#06b6d4');
  const amber = hexToRgb('#f59e0b');
  const rose = hexToRgb('#f43f5e');
  const gold = hexToRgb('#ffc107');

  const dateFmt = new Intl.DateTimeFormat('en-IN', {dateStyle: 'medium', timeZone: 'Asia/Kolkata'});
  const startLabel = safeText(dateFmt.format(new Date(report.range.since)));
  const endLabel = safeText(dateFmt.format(new Date(Date.parse(report.range.until) - 1)));
  const generatedLabel = safeText(
    new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(report.generatedAt)),
  );

  // ======================== PAGE 1: VISUAL DASHBOARD ========================
  const page1 = pdf.addPage([595.28, 841.89]);
  const margin = 36;
  const contentW = page1.getWidth() - margin * 2;

  // Subtle light background wash
  page1.drawRectangle({x: 0, y: 0, width: page1.getWidth(), height: page1.getHeight(), color: softBg});

  // Vibrant hero banner
  const heroH = 92;
  const heroY = page1.getHeight() - margin - heroH;
  page1.drawRectangle({x: margin, y: heroY, width: contentW, height: heroH, color: ink});
  page1.drawRectangle({x: margin, y: heroY + heroH - 5, width: contentW * 0.34, height: 5, color: indigo});
  page1.drawRectangle({x: margin + contentW * 0.34, y: heroY + heroH - 5, width: contentW * 0.33, height: 5, color: cyan});
  page1.drawRectangle({x: margin + contentW * 0.67, y: heroY + heroH - 5, width: contentW * 0.33, height: 5, color: gold});

  // Decorative geometric accent stripes on the right of hero
  page1.drawRectangle({x: margin + contentW - 88, y: heroY + 12, width: 72, height: 10, color: indigo});
  page1.drawRectangle({x: margin + contentW - 64, y: heroY + 28, width: 48, height: 10, color: emerald});
  page1.drawRectangle({x: margin + contentW - 104, y: heroY + 44, width: 88, height: 10, color: amber});

  page1.drawText('HACKPORTAL VISUAL ANALYTICS REPORT', {x: margin + 18, y: heroY + 64, size: 9, font: bold, color: gold});
  page1.drawText('Overall Hackathon Report', {x: margin + 18, y: heroY + 37, size: 22, font: bold, color: white});
  page1.drawText(`${startLabel} to ${endLabel} (IST)`, {x: margin + 18, y: heroY + 16, size: 10.5, font: regular, color: rgb(0.84, 0.88, 0.96)});

  // 6 Vibrant KPI Cards (2 rows x 3 cols)
  const s = report.summary;
  const kpis: {label: string; value: string; sub: string; accent: RGB}[] = [
    {
      label: 'VERIFIED PARTICIPANTS',
      value: s.verifiedParticipants.toLocaleString('en-IN'),
      sub: `+${s.judgesCreated} judges added`,
      accent: indigo,
    },
    {
      label: 'REGISTRATIONS STARTED',
      value: s.totalRegistrations.toLocaleString('en-IN'),
      sub: `${s.teamRegistrations} team | ${s.individualRegistrations} indiv.`,
      accent: violet,
    },
    {
      label: 'GROSS REVENUE CAPTURED',
      value: safeText(s.grossRevenueFormatted),
      sub: `${s.paymentsCaptured} payments captured`,
      accent: emerald,
    },
    {
      label: 'TEAMS CHECKED IN',
      value: s.teamsCheckedIn.toLocaleString('en-IN'),
      sub: `${s.problemSelections} problem selections`,
      accent: cyan,
    },
    {
      label: 'SUBMITTED PROJECTS',
      value: s.submissionsUpdated.toLocaleString('en-IN'),
      sub: `${s.evaluationsSubmitted} evaluations done`,
      accent: amber,
    },
    {
      label: 'PLATFORM ACTIVITY',
      value: s.activityLogEntries.toLocaleString('en-IN'),
      sub: `${s.feedbacksReceived} feedbacks | ${s.supportTicketsOpened} tickets`,
      accent: rose,
    },
  ];

  const kpiGap = 10;
  const kpiW = (contentW - kpiGap * 2) / 3;
  const kpiH = 62;
  let cursorY = heroY - 14;

  kpis.forEach((kpi, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = margin + col * (kpiW + kpiGap);
    const y = cursorY - (row + 1) * kpiH - row * kpiGap;
    drawCardShell(page1, x, y, kpiW, kpiH, kpi.accent);
    page1.drawText(kpi.label, {x: x + 10, y: y + kpiH - 17, size: 7.5, font: bold, color: muted});
    const valText = truncateText(kpi.value, bold, 15.5, kpiW - 20);
    page1.drawText(valText, {x: x + 10, y: y + 23, size: 15.5, font: bold, color: ink});
    page1.drawText(truncateText(kpi.sub, regular, 8, kpiW - 20), {x: x + 10, y: y + 9, size: 8, font: regular, color: muted});
  });

  cursorY -= kpiH * 2 + kpiGap + 14;

  // Chart 1: Daily/Weekly Trend Grouped Bar Chart
  const trendCardH = 216;
  const trendY = cursorY - trendCardH;
  drawCardShell(page1, margin, trendY, contentW, trendCardH, indigo);
  page1.drawText('Growth & Event Velocity', {x: margin + 14, y: trendY + trendCardH - 22, size: 12, font: bold, color: ink});
  page1.drawText(
    `${report.granularity === 'week' ? 'Weekly' : 'Daily'} trend: Verified accounts, Registrations, and Submissions`,
    {x: margin + 14, y: trendY + trendCardH - 35, size: 8.5, font: regular, color: muted},
  );

  // Legend top-right
  const legendItems: [string, RGB][] = [
    ['Accounts', indigo],
    ['Registrations', amber],
    ['Submissions', emerald],
  ];
  let lx = margin + contentW - 196;
  for (const [label, color] of legendItems) {
    page1.drawRectangle({x: lx, y: trendY + trendCardH - 23, width: 8, height: 8, color});
    page1.drawText(label, {x: lx + 11, y: trendY + trendCardH - 22, size: 8, font: bold, color: muted});
    lx += 66;
  }

  const plotX = margin + 34;
  const plotY = trendY + 30;
  const plotW = contentW - 50;
  const plotH = 132;
  const series = report.dailySeries.slice(-14); // Show up to 14 crisp intervals in PDF
  const maxTrendVal = Math.max(
    1,
    ...series.flatMap((d) => [d.accounts, d.registrations, d.submissions]),
  );

  // Gridlines + Y-axis labels
  const gridSteps = 4;
  for (let i = 0; i <= gridSteps; i += 1) {
    const gy = plotY + (plotH * i) / gridSteps;
    page1.drawLine({
      start: {x: plotX, y: gy},
      end: {x: plotX + plotW, y: gy},
      thickness: i === 0 ? 0.9 : 0.45,
      color: i === 0 ? rgb(0.75, 0.78, 0.85) : lightLine,
    });
    const tickVal = Math.round((maxTrendVal * i) / gridSteps);
    const labelStr = String(tickVal);
    page1.drawText(labelStr, {
      x: plotX - 6 - regular.widthOfTextAtSize(labelStr, 7.5),
      y: gy - 3,
      size: 7.5,
      font: regular,
      color: muted,
    });
  }

  // Grouped bars
  if (series.length > 0) {
    const slotW = plotW / series.length;
    const barW = Math.max(3, Math.min(11, (slotW - 8) / 3));
    const groupW = barW * 3 + 2;
    const labelEvery = series.length > 9 ? 2 : 1;

    series.forEach((pt, idx) => {
      const gx = plotX + idx * slotW + (slotW - groupW) / 2;
      const vals: [number, RGB][] = [
        [pt.accounts, indigo],
        [pt.registrations, amber],
        [pt.submissions, emerald],
      ];
      vals.forEach(([v, col], sIdx) => {
        if (v <= 0) return;
        const bh = Math.max(2, (v / maxTrendVal) * plotH);
        page1.drawRectangle({
          x: gx + sIdx * (barW + 1),
          y: plotY,
          width: barW,
          height: bh,
          color: col,
        });
      });

      if (idx % labelEvery === 0 || idx === series.length - 1) {
        const lbl = safeText(pt.label);
        const lw = regular.widthOfTextAtSize(lbl, 7);
        page1.drawText(lbl, {
          x: plotX + idx * slotW + slotW / 2 - lw / 2,
          y: plotY - 14,
          size: 7,
          font: regular,
          color: muted,
        });
      }
    });
  }

  cursorY = trendY - 14;

  // Bottom Row: Funnel Chart (Left) + Participation & Module Snapshot (Right)
  const lowerH = 266;
  const lowerY = cursorY - lowerH;
  const halfGap = 12;
  const halfW = (contentW - halfGap) / 2;

  // Left card: Engagement Funnel
  drawCardShell(page1, margin, lowerY, halfW, lowerH, cyan);
  page1.drawText('Event Engagement Funnel', {x: margin + 14, y: lowerY + lowerH - 22, size: 11.5, font: bold, color: ink});
  page1.drawText('Conversion from signups to evaluated teams', {x: margin + 14, y: lowerY + lowerH - 35, size: 8, font: regular, color: muted});

  const maxFunnel = Math.max(1, ...report.funnel.map((f) => f.value));
  const funnelBarMaxW = halfW - 118;
  let fy = lowerY + lowerH - 64;
  for (const stage of report.funnel) {
    const col = hexToRgb(stage.color);
    page1.drawText(truncateText(stage.shortLabel, bold, 8.5, 74), {x: margin + 14, y: fy + 5, size: 8.5, font: bold, color: ink});
    // Track
    page1.drawRectangle({x: margin + 88, y: fy + 2, width: funnelBarMaxW, height: 14, color: softBg});
    // Bar
    const bw = stage.value > 0 ? Math.max(4, (stage.value / maxFunnel) * funnelBarMaxW) : 0;
    if (bw > 0) {
      page1.drawRectangle({x: margin + 88, y: fy + 2, width: bw, height: 14, color: col});
    }
    const numStr = stage.value.toLocaleString('en-IN');
    page1.drawText(numStr, {
      x: margin + halfW - 12 - bold.widthOfTextAtSize(numStr, 8.5),
      y: fy + 5,
      size: 8.5,
      font: bold,
      color: ink,
    });
    fy -= 33;
  }

  // Right card: Participation Split + Module Activity
  const rightX = margin + halfW + halfGap;
  drawCardShell(page1, rightX, lowerY, halfW, lowerH, violet);
  page1.drawText('Participation Mix & Module Activity', {x: rightX + 14, y: lowerY + lowerH - 22, size: 11.5, font: bold, color: ink});
  page1.drawText('Team vs individual split & platform interactions', {x: rightX + 14, y: lowerY + lowerH - 35, size: 8, font: regular, color: muted});

  // Stacked split bar
  const splitY = lowerY + lowerH - 62;
  const splitW = halfW - 28;
  const totalPart = s.teamRegistrations + s.individualRegistrations;
  page1.drawRectangle({x: rightX + 14, y: splitY, width: splitW, height: 14, color: lightLine});
  if (totalPart > 0) {
    const teamW = (s.teamRegistrations / totalPart) * splitW;
    if (teamW > 0) page1.drawRectangle({x: rightX + 14, y: splitY, width: teamW, height: 14, color: indigo});
    if (splitW - teamW > 0) page1.drawRectangle({x: rightX + 14 + teamW, y: splitY, width: splitW - teamW, height: 14, color: amber});
  }
  const teamPct = totalPart ? Math.round((s.teamRegistrations / totalPart) * 100) : 0;
  const indivPct = totalPart ? 100 - teamPct : 0;
  page1.drawRectangle({x: rightX + 14, y: splitY - 14, width: 7, height: 7, color: indigo});
  page1.drawText(`Team: ${s.teamRegistrations} (${teamPct}%)`, {x: rightX + 24, y: splitY - 13, size: 8, font: bold, color: ink});
  page1.drawRectangle({x: rightX + 124, y: splitY - 14, width: 7, height: 7, color: amber});
  page1.drawText(`Individual: ${s.individualRegistrations} (${indivPct}%)`, {x: rightX + 134, y: splitY - 13, size: 8, font: bold, color: ink});

  // Module vertical bar chart inside right card
  const modPlotX = rightX + 16;
  const modPlotY = lowerY + 32;
  const modPlotW = halfW - 32;
  const modPlotH = 120;
  page1.drawLine({
    start: {x: modPlotX, y: modPlotY},
    end: {x: modPlotX + modPlotW, y: modPlotY},
    thickness: 0.8,
    color: rgb(0.75, 0.78, 0.85),
  });
  const modMax = Math.max(1, ...report.moduleActivity.map((m) => m.value));
  const modSlot = modPlotW / Math.max(1, report.moduleActivity.length);
  const modBarW = Math.min(20, modSlot - 10);
  report.moduleActivity.forEach((m, idx) => {
    const bx = modPlotX + idx * modSlot + (modSlot - modBarW) / 2;
    const bh = m.value > 0 ? Math.max(3, (m.value / modMax) * (modPlotH - 16)) : 0;
    const col = hexToRgb(m.color || '#6366f1');
    if (bh > 0) page1.drawRectangle({x: bx, y: modPlotY, width: modBarW, height: bh, color: col});
    const valStr = String(m.value);
    page1.drawText(valStr, {
      x: bx + modBarW / 2 - bold.widthOfTextAtSize(valStr, 7.5) / 2,
      y: modPlotY + bh + 4,
      size: 7.5,
      font: bold,
      color: ink,
    });
    const shortLbl = m.name.slice(0, 6);
    page1.drawText(shortLbl, {
      x: bx + modBarW / 2 - regular.widthOfTextAtSize(shortLbl, 6.5) / 2,
      y: modPlotY - 12,
      size: 6.5,
      font: regular,
      color: muted,
    });
  });

  // Page 1 footer
  page1.drawText(`Generated ${generatedLabel} IST | Page 1 of 2`, {
    x: margin,
    y: 22,
    size: 8,
    font: regular,
    color: muted,
  });

  // ======================== PAGE 2: DETAILED METRICS ========================
  const page2 = pdf.addPage([595.28, 841.89]);
  page2.drawRectangle({x: 0, y: 0, width: page2.getWidth(), height: page2.getHeight(), color: softBg});

  const subHeroH = 54;
  const subHeroY = page2.getHeight() - margin - subHeroH;
  page2.drawRectangle({x: margin, y: subHeroY, width: contentW, height: subHeroH, color: ink});
  page2.drawRectangle({x: margin, y: subHeroY + subHeroH - 4, width: contentW, height: 4, color: gold});
  page2.drawText('Detailed Activity & Payment Breakdown', {x: margin + 16, y: subHeroY + 26, size: 15, font: bold, color: white});
  page2.drawText(`${startLabel} to ${endLabel} (IST)`, {x: margin + 16, y: subHeroY + 10, size: 9.5, font: regular, color: rgb(0.84, 0.88, 0.96)});

  const groupColors = [indigo, emerald, cyan, amber, rose];
  let y = subHeroY - 16;

  report.groups.forEach((group, gIdx) => {
    const accent = groupColors[gIdx % groupColors.length];
    const rowH = 22;
    const headerH = 24;
    const blockH = headerH + group.metrics.length * rowH + 4;
    const blockY = y - blockH;

    // White card container
    page2.drawRectangle({
      x: margin,
      y: blockY,
      width: contentW,
      height: blockH,
      color: white,
      borderColor: lightLine,
      borderWidth: 0.75,
    });
    // Header bar
    page2.drawRectangle({x: margin, y: y - headerH, width: contentW, height: headerH, color: rgb(0.96, 0.97, 0.99)});
    page2.drawRectangle({x: margin, y: y - headerH, width: 4, height: headerH, color: accent});
    page2.drawText(safeText(group.label), {x: margin + 14, y: y - 16, size: 10.5, font: bold, color: ink});

    const maxGroupNum = Math.max(
      1,
      ...group.metrics.map((m) => (typeof m.value === 'number' ? m.value : 0)),
    );

    let ry = y - headerH - 15;
    group.metrics.forEach((metric, mIdx) => {
      const valueStr = safeText(
        typeof metric.value === 'number' ? metric.value.toLocaleString('en-IN') : metric.value,
      );
      page2.drawText(truncateText(metric.label, regular, 9.5, contentW - 190), {
        x: margin + 14,
        y: ry,
        size: 9.5,
        font: regular,
        color: ink,
      });

      // Subtle inline visual bar for numeric metrics
      if (typeof metric.value === 'number') {
        const barTrackX = margin + contentW - 165;
        const barTrackW = 84;
        page2.drawRectangle({x: barTrackX, y: ry + 1, width: barTrackW, height: 6, color: softBg});
        if (metric.value > 0) {
          const bw = Math.max(3, (metric.value / maxGroupNum) * barTrackW);
          page2.drawRectangle({x: barTrackX, y: ry + 1, width: bw, height: 6, color: accent});
        }
      }

      page2.drawText(valueStr, {
        x: margin + contentW - 14 - bold.widthOfTextAtSize(valueStr, 9.5),
        y: ry,
        size: 9.5,
        font: bold,
        color: ink,
      });

      if (mIdx < group.metrics.length - 1) {
        page2.drawLine({
          start: {x: margin + 12, y: ry - 7},
          end: {x: margin + contentW - 12, y: ry - 7},
          thickness: 0.45,
          color: lightLine,
        });
      }
      ry -= rowH;
    });

    y = blockY - 12;
  });

  // Page 2 footer notes
  page2.drawText(`Generated ${generatedLabel} IST | Page 2 of 2`, {x: margin, y: 46, size: 8.5, font: bold, color: muted});
  page2.drawText('Counts reflect the records available at export time. Gross payments are shown before refunds and fees.', {
    x: margin,
    y: 32,
    size: 8,
    font: regular,
    color: muted,
  });

  return pdf.save();
}
