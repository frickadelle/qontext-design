import { useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Loader2, ShieldCheck, Smartphone } from 'lucide-react';
import {
  startVonageVerification,
  verifyVonageCode,
  type AuthMeResponse,
  type VonageChannel,
} from '../lib/authApi';
import { QButton } from './QButton';

interface VonageAuthGateProps {
  auth: AuthMeResponse;
  onAuthenticated: () => void;
}

export function VonageAuthGate({ auth, onAuthenticated }: VonageAuthGateProps) {
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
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
      setError('Enter your phone number in international format (e.g. +491701234567).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const started = await startVonageVerification(phone.trim(), channel);
      setRequestId(started.requestId);
      setPhoneMasked(started.phoneMasked);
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
      setError('Enter the 6-digit verification code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await verifyVonageCode(requestId, code.trim());
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-[var(--sidebar)] text-[var(--foreground)] flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] rounded-[16px] border border-[var(--border)] bg-[var(--background)] p-7 shadow-[0_20px_50px_rgba(0,0,0,0.12)]">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[var(--primary)]/10 text-[var(--primary-text)] border border-[var(--primary)]/20 mb-4">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Protected by Vonage Verify v2</span>
        </div>

        <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--foreground)]">
          Sign in to Qontext Design
        </h1>
        <p className="text-[13.5px] text-[var(--muted-foreground)] mt-1.5 leading-[1.55]">
          {step === 'phone'
            ? 'Verify your phone number via Vonage 2FA to access workspaces, brand assets, and MCP keys.'
            : `Enter the 6-digit verification code sent to ${phoneMasked}.`}
        </p>

        {!auth.vonageConfigured && (
          <div className="mt-4 rounded-[10px] border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-3 py-2.5 text-[12.5px] text-[var(--foreground)]">
            Vonage credentials are not bound yet. In dev mock mode, request a code to receive a local test PIN.
          </div>
        )}

        {step === 'phone' ? (
          <form onSubmit={handleStart} className="mt-5 space-y-3.5">
            <div>
              <label htmlFor="vonage-phone" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1.5">
                Phone number (international format)
              </label>
              <div className="h-10 rounded-[9px] bg-[var(--sidebar)] border border-[var(--input)] px-3 flex items-center gap-2 focus-within:border-[var(--primary)]">
                <Smartphone className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />
                <input
                  id="vonage-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+49 170 1234567"
                  autoComplete="tel"
                  autoFocus
                  className="bg-transparent text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none flex-1"
                />
              </div>
              {auth.allowlistEnabled && (
                <p className="text-[11.5px] text-[var(--muted-foreground)] mt-1.5">
                  Only authorized team phone numbers can sign in.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="vonage-channel" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1.5">
                2FA Channel
              </label>
              <select
                id="vonage-channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value as VonageChannel)}
                className="w-full h-10 rounded-[9px] bg-[var(--sidebar)] border border-[var(--input)] px-3 text-[13.5px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
              >
                {auth.channels.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch === 'sms'
                      ? 'SMS OTP'
                      : ch === 'whatsapp'
                        ? 'WhatsApp OTP (SMS fallback)'
                        : 'Silent Auth (SMS fallback)'}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div role="alert" className="rounded-[8px] border border-[#ef4444]/35 bg-[#ef4444]/10 px-3 py-2 text-[12.5px] text-[#ef4444]">
                {error}
              </div>
            )}

            <QButton variant="primary" type="submit" disabled={busy} className="w-full h-10 justify-center">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              <span>{busy ? 'Sending code…' : 'Send Vonage 2FA code'}</span>
            </QButton>
          </form>
        ) : (
          <form onSubmit={handleVerify} className="mt-5 space-y-3.5">
            {devHint && (
              <div className="rounded-[8px] border border-[var(--primary)]/30 bg-[var(--primary)]/10 px-3 py-2 text-[12.5px] text-[var(--foreground)]">
                Dev mock code: <code className="font-mono-code font-semibold">{devHint}</code>
              </div>
            )}

            <div>
              <label htmlFor="vonage-code" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1.5">
                Verification code
              </label>
              <input
                id="vonage-code"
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
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{busy ? 'Verifying…' : 'Verify & continue'}</span>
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
              <span>Use a different phone number</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
