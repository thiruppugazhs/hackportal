'use client';

import {useState,useTransition} from 'react';
import {login} from '@/app/actions';
import PasswordInput from './password-input';

async function enableSystemNotificationsOnLogin() {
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
    // Allow sign-in to proceed if browser notifications or service workers are unavailable.
  }
}

export default function LoginForm() {
  const [requesting, setRequesting] = useState(false);
  const [isPending, startTransition] = useTransition();
  const pending = requesting || isPending;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const formData = new FormData(e.currentTarget);
    setRequesting(true);
    try {
      await enableSystemNotificationsOnLogin();
    } finally {
      setRequesting(false);
    }
    startTransition(async () => {
      await login(formData);
    });
  }

  return (
    <form className="stack" onSubmit={handleSubmit}>
      <label>
        Email address
        <input
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          disabled={pending}
        />
      </label>
      <PasswordInput minLength={1} autoComplete="current-password" />
      <button type="submit" className="btn" disabled={pending} aria-busy={pending}>
        {pending ? 'Please wait…' : 'Sign in'}
      </button>
    </form>
  );
}
