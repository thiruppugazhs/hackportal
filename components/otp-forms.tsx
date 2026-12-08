'use client';

import {useRef,useState,useTransition} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {requestSignupOtp,signup,requestSelectionOtp,choose} from '@/app/actions';
import PasswordInput from './password-input';
import OtpInput from './otp-input';

async function requestNotificationPermissionQuietly() {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  try {
    const permission =
      Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
    if (permission === 'granted' && 'serviceWorker' in navigator) {
      await navigator.serviceWorker.register('/notification-worker.js');
    }
  } catch {
    // Allow sign-up to proceed if notifications are blocked or unsupported.
  }
}

export function SignupForm() {
  const router = useRouter();
  const [step, setStep] = useState<'details' | 'verify'>('details');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [otp, setOtp] = useState('');
  const [notice, setNotice] = useState('');
  const [isError, setIsError] = useState(false);
  const [busy, start] = useTransition();
  const submittingOtpRef = useRef(false);

  function handleDetailsSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const nextName = String(form.get('name') || '').trim();
    const nextPhone = String(form.get('phone') || '').trim();
    const nextEmail = String(form.get('email') || '').trim().toLowerCase();
    const nextPassword = String(form.get('password') || '');
    const nextConfirm = String(form.get('confirm') || '');

    if (nextName.length < 2) {
      setIsError(true);
      setNotice('Enter your full name.');
      return;
    }
    if (nextPhone.length < 7) {
      setIsError(true);
      setNotice('Enter a valid mobile number.');
      return;
    }
    if (nextPassword.length < 8) {
      setIsError(true);
      setNotice('Password must be at least 8 characters.');
      return;
    }
    if (nextPassword !== nextConfirm) {
      setIsError(true);
      setNotice('Passwords do not match.');
      return;
    }

    setName(nextName);
    setPhone(nextPhone);
    setEmail(nextEmail);
    setPassword(nextPassword);
    setConfirm(nextConfirm);
    setNotice('');
    setIsError(false);

    start(async () => {
      const otpRequest = new FormData();
      otpRequest.set('email', nextEmail);
      try {
        const r = await requestSignupOtp(otpRequest);
        if (r.error) {
          setIsError(true);
          setNotice(r.error);
        } else {
          setOtp('');
          setNotice('');
          setIsError(false);
          setStep('verify');
        }
      } catch {
        setIsError(true);
        setNotice('Unable to send verification code. Try again.');
      }
    });
  }

  function submitVerification(codeToVerify: string) {
    if (busy || submittingOtpRef.current) return;
    if (!/^\d{6}$/.test(codeToVerify)) {
      setIsError(true);
      setNotice('Enter all 6 digits of your verification code.');
      return;
    }
    submittingOtpRef.current = true;
    setNotice('');
    setIsError(false);

    const f = new FormData();
    f.set('name', name);
    f.set('phone', phone);
    f.set('email', email);
    f.set('password', password);
    f.set('confirm', confirm);
    f.set('otp', codeToVerify);

    start(async () => {
      try {
        const r = await signup(f);
        if (r.error) {
          setIsError(true);
          setNotice(r.error);
        } else {
          await requestNotificationPermissionQuietly();
          router.replace(r.redirectTo || '/participant/dashboard');
          router.refresh();
        }
      } catch {
        setIsError(true);
        setNotice('Unable to create account. Try again.');
      } finally {
        submittingOtpRef.current = false;
      }
    });
  }

  function resendCode() {
    if (busy) return;
    setNotice('');
    setIsError(false);
    start(async () => {
      const f = new FormData();
      f.set('email', email);
      try {
        const r = await requestSignupOtp(f);
        if (r.error) {
          setIsError(true);
          setNotice(r.error);
        } else {
          setOtp('');
          setIsError(false);
          setNotice('A new verification code has been sent to your email.');
        }
      } catch {
        setIsError(true);
        setNotice('Unable to resend code. Try again.');
      }
    });
  }

  if (step === 'verify') {
    return (
      <div className="stack">
        <div className="stack" style={{gap: 8}}>
          <h1>Verify your email</h1>
          <p className="otp-sent-copy">
            Enter the 6-digit verification code sent to{' '}
            <span className="otp-email-inline">
              <strong>{email}</strong>
              <button
                type="button"
                className="otp-edit-inline"
                disabled={busy}
                onClick={() => {
                  setStep('details');
                  setOtp('');
                  setNotice('');
                  setIsError(false);
                }}
              >
                Edit details
              </button>
            </span>
          </p>
        </div>

        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            submitVerification(otp);
          }}
        >
          <OtpInput
            autoFocus
            disabled={busy}
            value={otp}
            onChange={(next) => {
              setOtp(next);
              if (isError) {
                setNotice('');
                setIsError(false);
              }
            }}
            onComplete={(completedCode) => submitVerification(completedCode)}
          />

          {notice && (
            <p className={isError ? 'error' : 'muted'} role={isError ? 'alert' : 'status'}>
              {notice}
            </p>
          )}

          <button type="submit" className="btn" disabled={busy || otp.length < 6} aria-busy={busy}>
            {busy ? 'Verifying…' : 'Verify & continue'}
          </button>
          <button type="button" className="btn secondary" disabled={busy} onClick={resendCode}>
            Resend code
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="stack" style={{gap: 8}}>
        <h1>Create your account</h1>
        <p>Create an account to join the hackathon.</p>
      </div>

      <form className="stack" onSubmit={handleDetailsSubmit}>
        <label>
          Full name
          <input
            name="name"
            required
            minLength={2}
            defaultValue={name}
            disabled={busy}
          />
        </label>
        <label>
          Mobile number
          <input
            name="phone"
            type="tel"
            required
            minLength={7}
            defaultValue={phone}
            disabled={busy}
          />
        </label>
        <label>
          Email address
          <input
            name="email"
            type="email"
            required
            defaultValue={email}
            disabled={busy}
          />
        </label>
        <PasswordInput autoComplete="new-password" />
        <PasswordInput name="confirm" label="Confirm password" autoComplete="new-password" />

        {notice && (
          <p className={isError ? 'error' : 'muted'} role={isError ? 'alert' : 'status'}>
            {notice}
          </p>
        )}

        <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
          {busy ? 'Sending code…' : 'Create account'}
        </button>
      </form>

      <div className="row">
        <Link href="/forgot-password">Forgot password?</Link>
        <Link href="/login">Sign in</Link>
      </div>
    </div>
  );
}

export function SelectionForm({
  id,
  disabled,
  selected,
  open,
}: {
  id: string;
  disabled: boolean;
  selected: boolean;
  open: boolean;
}) {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, start] = useTransition();

  function request() {
    start(async () => {
      const f = new FormData();
      f.set('id', id);
      try {
        const r = await requestSelectionOtp(f);
        if (r.error) setNotice(r.error);
        else {
          setSent(true);
          setNotice('Code sent. Enter it to reserve your spot.');
        }
      } catch {
        setNotice('Unable to send code. Try again.');
      }
    });
  }

  if (disabled) {
    return (
      <button className="btn" disabled>
        {selected ? 'Selected' : !open ? 'View only — selection closed' : 'Unavailable'}
      </button>
    );
  }

  return (
    <div className="stack">
      <button className="btn secondary" type="button" disabled={busy} onClick={request}>
        {sent ? 'Resend code' : 'Select problem'}
      </button>
      {sent && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            f.set('id', id);
            start(async () => {
              try {
                const r = await choose(f);
                if (r.error) setNotice(r.error);
                else {
                  setNotice('Problem statement registered successfully.');
                  setSent(false);
                  router.refresh();
                }
              } catch {
                setNotice('Unable to verify selection. Try again.');
              }
            });
          }}
        >
          <OtpInput disabled={busy} autoFocus />
          <button className="btn" disabled={busy}>
            Confirm selection
          </button>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
