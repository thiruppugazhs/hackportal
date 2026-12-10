'use client';

import {useState} from 'react';
import {Download} from 'lucide-react';

export default function AdminReports({initialStart, initialEnd}: {initialStart: string; initialEnd: string}) {
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd);

  return <section className="card stack" aria-labelledby="overall-report-heading">
    <div className="stack" style={{gap: 6}}>
      <h2 id="overall-report-heading">Overall activity report</h2>
      <p className="muted">Both dates are included in Indian Standard Time (IST).</p>
    </div>
    <form action="/api/reports/overall" method="get" className="stack">
      <div className="fields">
        <label>Start date<input type="date" name="start" value={start} onChange={event => setStart(event.target.value)} required/></label>
        <label>End date<input type="date" name="end" value={end} min={start || undefined} onChange={event => setEnd(event.target.value)} required/></label>
      </div>
      <div className="record-row-actions">
        <button className="btn" name="format" value="pdf"><Download size={16} aria-hidden="true"/> Download PDF</button>
        <button className="btn secondary" name="format" value="csv">Download CSV</button>
      </div>
    </form>
  </section>;
}
