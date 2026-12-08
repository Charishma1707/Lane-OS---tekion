'use client';

import { Mic, Square, Trash2 } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { useT } from '@/lib/i18n/I18nProvider';

interface VoiceRecorderProps {
  value: Blob | File | null;
  onChange: (audio: Blob | File | null) => void;
}

/** Record a voice note (up to 30 s). Hindi, Marathi and English are understood. */
export function VoiceRecorder({ value, onChange }: VoiceRecorderProps) {
  const t = useT();
  const rec = useVoiceRecorder();

  useEffect(() => { if (rec.blob) onChange(rec.blob); }, [rec.blob, onChange]);

  const clear = () => { rec.reset(); onChange(null); };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {rec.recording ? (
          <Button type="button" variant="destructive" onClick={rec.stop}><Square className="size-4" aria-hidden />{t('chat.stopRecording', { n: rec.seconds, max: rec.maxSeconds })}</Button>
        ) : (
          <Button type="button" variant="outline" onClick={rec.start} disabled={!rec.supported}><Mic className="size-4" aria-hidden />{t('chat.record')}</Button>
        )}
        {value && !rec.recording && <Button type="button" variant="ghost" size="sm" onClick={clear}><Trash2 className="size-4" aria-hidden />{t('chat.removeVoice')}</Button>}
      </div>
      {rec.recording && <p className="flex items-center gap-2 text-sm text-destructive" role="status"><span className="size-2 animate-pulse rounded-full bg-destructive" />{t('chat.recording')}</p>}
      {value && !rec.recording && <audio controls src={URL.createObjectURL(value)} className="h-10 w-full max-w-sm" />}
      {rec.error && <p className="text-sm text-destructive" role="alert">{rec.error}</p>}
    </div>
  );
}
