'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import jsQR from 'jsqr';
import {Camera,CameraOff,CheckCircle2,QrCode,Search,Upload,UserCheck} from 'lucide-react';
import {lookupAttendanceTicket,markTeamAttendance,type ScannedAttendanceTeam} from '@/app/actions';
import TeamAvatar from './team-avatar';

function formatTime(iso: string | null, timezone: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {timeZone: timezone});
}

export default function AttendanceScanner({timezone = 'Asia/Kolkata'}: {timezone?: string}) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const busyLookupRef = useRef(false);
  const lastScannedRef = useRef<{value: string; at: number}>({value: '', at: 0});

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [scannedTeam, setScannedTeam] = useState<ScannedAttendanceTeam | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleLookup = useCallback(async (rawCode: string, fromCamera = false) => {
    const trimmed = rawCode.trim();
    if (!trimmed || busyLookupRef.current) return;
    if (fromCamera) {
      const now = Date.now();
      if (lastScannedRef.current.value === trimmed && now - lastScannedRef.current.at < 3000) {
        return;
      }
      lastScannedRef.current = {value: trimmed, at: now};
    }

    busyLookupRef.current = true;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const result = await lookupAttendanceTicket(trimmed);
      if (!result.ok) {
        setError(result.error);
        setScannedTeam(null);
      } else {
        setScannedTeam(result.team);
        if (fromCamera) stopCamera();
      }
    } catch {
      setError('Unable to verify ticket. Please try again.');
    } finally {
      busyLookupRef.current = false;
      setLoading(false);
    }
  }, [stopCamera]);

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0 && video.videoHeight > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });
        if (decoded?.data) {
          void handleLookup(decoded.data, true);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, [handleLookup]);

  async function startCamera() {
    setCameraError('');
    setError('');
    setNotice('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available in this browser. Upload a QR image or enter the Registration ID.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: {ideal: 'environment'}},
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      rafRef.current = requestAnimationFrame(scanFrame);
    } catch {
      stopCamera();
      setCameraError('Could not access camera. Allow camera permission or enter the Registration ID below.');
    }
  }

  async function handleImageUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      bitmap.close();
      if (!decoded?.data) {
        setError('No QR code could be read from that image. Try a clearer image or enter the Registration ID.');
        return;
      }
      await handleLookup(decoded.data);
    } catch {
      setError('Could not read the uploaded image. Try scanning with the camera or entering the Registration ID.');
    }
  }

  async function handleCheckIn() {
    if (!scannedTeam || checkingIn || scannedTeam.checkedIn || scannedTeam.status !== 'approved') return;
    setCheckingIn(true);
    setError('');
    setNotice('');
    try {
      const result = await markTeamAttendance(scannedTeam.id);
      if (!result.ok) {
        setError(result.error);
      } else {
        setScannedTeam((prev) =>
          prev ? {...prev, checkedIn: true, checkedInAt: result.checkedInAt} : null,
        );
        setNotice(
          result.alreadyCheckedIn
            ? `${scannedTeam.name} was already checked in.`
            : `${scannedTeam.name} checked in successfully.`,
        );
        router.refresh();
      }
    } catch {
      setError('Could not mark attendance. Please try again.');
    } finally {
      setCheckingIn(false);
    }
  }

  return (
    <section className="attendance-scanner-grid" aria-label="QR ticket scanner">
      <div className="card stack attendance-scan-card">
        <div className="row">
          <div>
            <h2>QR code scanner</h2>
            <p className="muted">Scan the QR code on the participant’s event ticket PDF.</p>
          </div>
          <div className="attendance-scan-controls">
            <button
              type="button"
              className={cameraActive ? 'btn secondary' : 'btn'}
              onClick={() => (cameraActive ? stopCamera() : void startCamera())}
            >
              {cameraActive ? <CameraOff size={16} aria-hidden="true" /> : <Camera size={16} aria-hidden="true" />}
              {cameraActive ? 'Stop camera' : 'Start scanner'}
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} aria-hidden="true" />
              Scan image
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => void handleImageUpload(e)}
            />
          </div>
        </div>

        <div className={'scanner-viewport ' + (cameraActive ? 'is-live' : '')}>
          <video ref={videoRef} className="scanner-video" playsInline muted />
          <canvas ref={canvasRef} hidden />
          {!cameraActive && (
            <div className="scanner-placeholder">
              <QrCode size={42} strokeWidth={1.6} aria-hidden="true" />
              <p>Click <strong>Start scanner</strong> to scan a ticket QR code with your camera.</p>
            </div>
          )}
          {cameraActive && <div className="scanner-frame" aria-hidden="true" />}
        </div>

        {cameraError && (
          <p className="error" role="alert">
            {cameraError}
          </p>
        )}

        <form
          className="scanner-manual-form"
          onSubmit={(e) => {
            e.preventDefault();
            void handleLookup(manualInput);
          }}
        >
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Or enter Registration ID (e.g. HACK-0001)…"
            aria-label="Registration ID or ticket code"
            disabled={loading}
          />
          <button type="submit" className="btn secondary" disabled={loading || !manualInput.trim()}>
            <Search size={16} aria-hidden="true" />
            {loading ? 'Looking up…' : 'Lookup'}
          </button>
        </form>
      </div>

      <div className="card stack attendance-preview-card">
        <h2>Scanned team details</h2>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="attendance-success-banner" role="status">
            <CheckCircle2 size={17} aria-hidden="true" />
            <span>{notice}</span>
          </p>
        )}

        {!scannedTeam ? (
          <div className="empty">
            <span className="empty-icon">
              <QrCode size={23} strokeWidth={1.7} />
            </span>
            <span>Scan a ticket QR code or look up a Registration ID to view team details and check in.</span>
          </div>
        ) : (
          <div className="stack">
            <div className="row">
              <div className="team-identity-inline">
                <TeamAvatar avatarId={scannedTeam.avatar} teamName={scannedTeam.name} size="md" />
                <div>
                  <h3 className="attendance-team-title">{scannedTeam.name}</h3>
                  <p className="muted">
                    {scannedTeam.code} · <span className="team-status">{scannedTeam.kind}</span> ·{' '}
                    {scannedTeam.members.length} {scannedTeam.members.length === 1 ? 'member' : 'members'}
                  </p>
                </div>
              </div>
              <span className={'health-status ' + (scannedTeam.checkedIn ? 'health-ok' : 'health-attention')}>
                {scannedTeam.checkedIn ? 'Checked in' : 'Not checked in'}
              </span>
            </div>

            <dl className="team-overview attendance-team-meta">
              <div>
                <dt>Registration status</dt>
                <dd className="team-status">{scannedTeam.status}</dd>
              </div>
              <div>
                <dt>Check-in time</dt>
                <dd>{scannedTeam.checkedIn ? formatTime(scannedTeam.checkedInAt, timezone) : 'Pending'}</dd>
              </div>
              {scannedTeam.problemTitle && (
                <div>
                  <dt>Problem statement</dt>
                  <dd>{scannedTeam.problemTitle}</dd>
                </div>
              )}
            </dl>

            <div className="stack">
              <h3>Team members</h3>
              <div className="table-wrap attendance-members-table">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Phone</th>
                      <th>College</th>
                      <th>Roll</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scannedTeam.members.map((m) => (
                      <tr key={m.id}>
                        <td>{m.name}</td>
                        <td>{m.email}</td>
                        <td>{m.phone}</td>
                        <td>{[m.college, m.department].filter(Boolean).join(' · ')}</td>
                        <td>{m.roll}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {scannedTeam.status !== 'approved' && (
              <p className="error" role="alert">
                This team’s registration status is <strong>{scannedTeam.status}</strong>. Only approved teams can check in.
              </p>
            )}

            <div className="row" style={{justifyContent: 'flex-end'}}>
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  setScannedTeam(null);
                  setManualInput('');
                  setError('');
                  setNotice('');
                  void startCamera();
                }}
              >
                Scan next
              </button>
              <button
                type="button"
                className="btn"
                disabled={checkingIn || scannedTeam.checkedIn || scannedTeam.status !== 'approved'}
                aria-busy={checkingIn}
                onClick={() => void handleCheckIn()}
              >
                <UserCheck size={17} aria-hidden="true" />
                {checkingIn ? 'Checking in…' : scannedTeam.checkedIn ? 'Already checked in' : 'Check In'}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
