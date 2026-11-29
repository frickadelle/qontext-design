import { useState, type FormEvent } from 'react';
import { ArrowLeft, Loader2, Lock, Smartphone, User } from 'lucide-react';
import {
  startPhoneVerification,
  verifyPhoneCode,
  type AuthMeResponse,
  type VonageChannel,
} from '../lib/authApi';
import { QButton } from './QButton';

interface AuthGateProps {
  auth: AuthMeResponse;
  onAuthenticated: () => void;
}

export function AuthGate({ auth, onAuthenticated }: AuthGateProps) {
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [recognizedName, setRecognizedName] = useState<string | null>(null);
  const [channel, setChannel] = useState<VonageChannel>(auth.channels[0] ?? 'sms');
  const [requestId, setRequestId] = useState('');
  const [phoneMasked, setPhoneMasked] = useState('');
  const [code, setCode] = useState('');
  const [devHint, setDevHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStart = async (e: FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) {
      setError('Enter your phone number in international format (e.g. +49 160 2465291).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const started = await startPhoneVerification(phone.trim(), channel, displayName.trim() || undefined);
      setRequestId(started.requestId);
      setPhoneMasked(started.phoneMasked);
      setRecognizedName(started.displayName ?? null);
      setDevHint(started.devCodeHint ?? null);
      setStep('code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError('Enter the 6-digit code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await verifyPhoneCode(requestId, code.trim(), displayName.trim() || undefined);
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-[var(--sidebar)] text-[var(--foreground)] flex items-center justify-center p-4">
      <div className="w-full max-w-[400px] rounded-[16px] border border-[var(--border)] bg-[var(--background)] p-7 shadow-[0_20px_50px_rgba(0,0,0,0.10)]">
        <div className="w-9 h-9 rounded-[10px] bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mb-4">
          <Lock className="w-4 h-4 text-[var(--foreground)]" strokeWidth={1.75} />
        </div>

        <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--foreground)]">
          Sign in to Qontext Design
        </h1>
        <p className="text-[13.5px] text-[var(--muted-foreground)] mt-1 leading-[1.55]">
          {step === 'phone'
            ? 'Enter your team phone number to sign in and unlock your personal MCP connection.'
            : recognizedName
              ? `Welcome back, ${recognizedName}. Enter the 6-digit code sent to ${phoneMasked}.`
              : `Enter the 6-digit code sent to ${phoneMasked}.`}
        </p>

        {step === 'phone' ? (
          <form onSubmit={handleStart} className="mt-5 space-y-3.5">
            <div>
              <label htmlFor="qtx-phone" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1.5">
                Phone number
              </label>
              <div className="h-10 rounded-[9px] bg-[var(--sidebar)] border border-[var(--input)] px-3 flex items-center gap-2 focus-within:border-[var(--primary)]">
                <Smartphone className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />
                <input
                  id="qtx-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+49 160 2465291"
                  autoComplete="tel"
                  autoFocus
                  className="bg-transparent text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none flex-1"
                />
              </div>
            </div>

            <div>
              <label htmlFor="qtx-name" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1.5">
                Your name <span className="font-normal text-[var(--muted-foreground)]">(optional if saved)</span>
              </label>
              <div className="h-10 rounded-[9px] bg-[var(--sidebar)] border border-[var(--input)] px-3 flex items-center gap-2 focus-within:border-[var(--primary)]">
                <User className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />
                <input
                  id="qtx-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Julius Frick or Luca Buss"
                  autoComplete="name"
                  className="bg-transparent text-[13.5px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none flex-1"
                />
              </div>
            </div>

            {auth.channels.length > 1 && (
              <div>
                <label htmlFor="qtx-channel" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1.5">
                  Delivery method
                </label>
                <select
                  id="qtx-channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as VonageChannel)}
                  className="w-full h-10 rounded-[9px] bg-[var(--sidebar)] border border-[var(--input)] px-3 text-[13.5px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                >
                  {auth.channels.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch === 'sms'
                        ? 'SMS code'
                        : ch === 'whatsapp'
                          ? 'WhatsApp (SMS fallback)'
                          : 'Silent Auth (SMS fallback)'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-[8px] border border-[#ef4444]/35 bg-[#ef4444]/10 px-3 py-2 text-[12.5px] text-[#ef4444]">
                {error}
              </div>
            )}

            <QButton variant="primary" type="submit" disabled={busy} className="w-full h-10 justify-center">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{busy ? 'Sending code…' : 'Continue'}</span>
            </QButton>
          </form>
        ) : (
          <form onSubmit={handleVerify} className="mt-5 space-y-3.5">
            {devHint && (
              <div className="rounded-[8px] border border-[var(--primary)]/30 bg-[var(--primary)]/10 px-3 py-2 text-[12.5px] text-[var(--foreground)]">
                Local test code: <code className="font-mono-code font-semibold">{devHint}</code>
              </div>
            )}

            {!recognizedName && !displayName.trim() && (
              <div>
                <label htmlFor="qtx-name-step2" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1.5">
                  Your name
                </label>
                <input
                  id="qtx-name-step2"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Luca Buss"
                  className="w-full h-10 rounded-[9px] bg-[var(--sidebar)] border border-[var(--input)] px-3 text-[13.5px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                />
              </div>
            )}

            <div>
              <label htmlFor="qtx-code" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1.5">
                6-digit verification code
              </label>
              <input
                id="qtx-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={10}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                autoFocus
                className="w-full h-11 rounded-[9px] bg-[var(--sidebar)] border border-[var(--input)] px-3 text-center font-mono-code text-[18px] tracking-[0.25em] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--primary)]"
              />
            </div>

            {error && (
              <div role="alert" className="rounded-[8px] border border-[#ef4444]/35 bg-[#ef4444]/10 px-3 py-2 text-[12.5px] text-[#ef4444]">
                {error}
              </div>
            )}

            <QButton variant="primary" type="submit" disabled={busy} className="w-full h-10 justify-center">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{busy ? 'Signing in…' : 'Sign in'}</span>
            </QButton>

            <button
              type="button"
              onClick={() => {
                setStep('phone');
                setCode('');
                setError(null);
              }}
              className="w-full h-9 rounded-[8px] border border-[var(--border)] text-[12.5px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Use a different number</span>
            </button>
          </form>
        )}

        <p className="mt-5 text-[11.5px] text-[var(--muted-foreground)] text-center">
          SMS verification powered by Vonage · Stay signed in for 30 days
        </p>
      </div>
    </div>
  );
}
