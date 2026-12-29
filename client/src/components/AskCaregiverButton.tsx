/** Visible, friendly "Ask my caregiver" button, shown on every patient screen. */
import { HandHelping } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { getTTS } from '../tts/TTSProvider';

export function AskCaregiverButton({
  context,
  large = false,
  inHeader = false,
}: {
  context?: string;
  large?: boolean;
  /** In the top bar: the reply drops down below the bar instead of stretching it. */
  inHeader?: boolean;
}) {
  const { patient } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ask = async () => {
    if (!patient) return;
    setBusy(true);
    try {
      const r = await api<{ message: string }>(`/api/patients/${patient.id}/help-requests`, {
        body: { context },
      });
      setMessage(r.message);
      void getTTS().speak(r.message, {
        rate: patient.preferences.voiceRate,
        lang: patient.preferences.language,
      });
    } catch {
      setMessage('Please call out to your caregiver, or someone nearby.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-stretch gap-2">
      <button
        type="button"
        className={`btn-help max-sm:px-[min(0.75rem,3vw)] max-sm:leading-tight ${large ? 'min-h-[72px] text-xl' : ''}`}
        onClick={ask}
        disabled={busy}
      >
        <HandHelping size={24} aria-hidden className="shrink-0" /> Ask my caregiver
      </button>
      {message && inHeader && (
        <div className="absolute inset-x-0 top-full p-3">
          <div
            role="status"
            className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn-ink/30 bg-warn-bg p-4 text-warn-ink shadow-lg"
          >
            <span className="min-w-0 flex-1 basis-48">{message}</span>
            <button type="button" className="btn-secondary" onClick={() => setMessage(null)}>
              OK
            </button>
          </div>
        </div>
      )}
      {message && !inHeader && (
        <p role="status" className="rounded-2xl bg-warn-bg p-3 text-warn-ink">
          {message}
        </p>
      )}
    </div>
  );
}
