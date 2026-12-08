'use client';

import {useEffect,useRef,useState} from 'react';

const LENGTH = 6;
const onlyDigits = (value: string) => value.replace(/\D/g, '').slice(0, LENGTH);

type OtpInputProps = {
  value?: string;
  onChange?: (code: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  label?: string;
};

export default function OtpInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  autoFocus = false,
  label = 'Enter verification code',
}: OtpInputProps) {
  const [internal, setInternal] = useState('');
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const code = value !== undefined ? onlyDigits(value) : internal;

  const digits = Array.from({length: LENGTH}, (_, i) => code[i] || '');

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputsRef.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  function updateCode(nextSlots: string[]) {
    const joined = nextSlots.join('').replace(/\D/g, '').slice(0, LENGTH);
    if (value === undefined) setInternal(joined);
    onChange?.(joined);
    if (joined.length === LENGTH && nextSlots.every((d) => /^\d$/.test(d))) {
      onComplete?.(joined);
    }
  }

  function handleChange(index: number, raw: string) {
    const incoming = raw.replace(/\D/g, '');
    if (!incoming) {
      const next = [...digits];
      next[index] = '';
      updateCode(next);
      return;
    }

    const next = [...digits];
    if (incoming.length > 1) {
      const start = incoming.length >= LENGTH ? 0 : index;
      const slice = incoming.slice(0, LENGTH - start);
      for (let i = 0; i < slice.length; i++) {
        next[start + i] = slice[i];
      }
      updateCode(next);
      const focusIndex = Math.min(start + slice.length, LENGTH - 1);
      inputsRef.current[focusIndex]?.focus();
      return;
    }

    next[index] = incoming;
    updateCode(next);
    if (index < LENGTH - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace') {
      if (digits[index]) {
        event.preventDefault();
        const next = [...digits];
        next[index] = '';
        updateCode(next);
      } else if (index > 0) {
        event.preventDefault();
        const next = [...digits];
        next[index - 1] = '';
        updateCode(next);
        inputsRef.current[index - 1]?.focus();
      }
      return;
    }
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      inputsRef.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < LENGTH - 1) {
      event.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handlePaste(index: number, event: React.ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const pasted = onlyDigits(event.clipboardData.getData('text'));
    if (!pasted) return;
    const next = [...digits];
    const start = pasted.length >= LENGTH ? 0 : index;
    const slice = pasted.slice(0, LENGTH - start);
    for (let i = 0; i < slice.length; i++) {
      next[start + i] = slice[i];
    }
    updateCode(next);
    const focusIndex = Math.min(start + slice.length, LENGTH - 1);
    inputsRef.current[focusIndex]?.focus();
  }

  return (
    <div className="otp-field">
      <span className="otp-label-text">{label}</span>
      <input type="hidden" name="otp" value={code} />
      <div className="otp-boxes" dir="ltr" role="group" aria-label="Six-digit verification code">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputsRef.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            pattern="[0-9]*"
            maxLength={LENGTH}
            className="otp-box"
            value={digit}
            disabled={disabled}
            aria-label={`Digit ${index + 1} of ${LENGTH}`}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={(e) => handlePaste(index, e)}
          />
        ))}
      </div>
    </div>
  );
}
