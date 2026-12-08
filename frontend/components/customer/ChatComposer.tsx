'use client';

import { Send } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useT } from '@/lib/i18n/I18nProvider';
import { PhotoPicker } from './PhotoPicker';
import { VoiceRecorder } from './VoiceRecorder';

export interface ChatDraft {
  text: string;
  photos: File[];
  audio: Blob | null;
}

interface ChatComposerProps {
  onSend: (draft: ChatDraft) => Promise<void>;
  disabled?: boolean;
  initialText?: string;
}

/** One message: words, a voice note, photos, or any mix. Nothing is cleared until it has really been sent. */
export function ChatComposer({ onSend, disabled = false, initialText = '' }: ChatComposerProps) {
  const t = useT();
  const [text, setText] = useState(initialText);
  const [photos, setPhotos] = useState<File[]>([]);
  const [audio, setAudio] = useState<Blob | null>(null);
  const [sending, setSending] = useState(false);
  const empty = !text.trim() && !audio && photos.length === 0;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    try {
      await onSend({ text: text.trim(), photos, audio });
      setText('');
      setPhotos([]);
      setAudio(null);
    } catch {
      // The caller says what went wrong; keeping the message lets the customer send it again.
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="space-y-3 rounded-xl border bg-card p-4" onSubmit={submit}>
      <Textarea aria-label={t('chat.messageLabel')} rows={2} maxLength={1000} placeholder={t('chat.placeholder')}
        value={text} readOnly={sending} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap items-start gap-3">
        <PhotoPicker files={photos} onChange={setPhotos} />
        <VoiceRecorder value={audio} onChange={setAudio} />
        <Button type="submit" className="ml-auto" disabled={disabled || sending || empty}>
          <Send className="size-4" aria-hidden />{t('common.send')}
        </Button>
      </div>
    </form>
  );
}
