'use client';

import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { StreamedText } from '@/components/motion/StreamedText';
import { fileUrl } from '@/lib/api';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import type { ChatMessage } from '@/types';

/** The conversation, oldest first: the customer on the right, LaneOS on the left, danger warnings made to stand out. */
export function ChatThread({ messages }: { messages: ChatMessage[] }) {
  const t = useT();
  // Replies already there when the chat opened are shown as they are; only ones that arrive afterwards are written out.
  const [seen] = useState(() => new Set(messages.map((m) => m.id)));
  return (
    <ol className="space-y-3" aria-label={t('chat.conversation')}>
      {messages.map((message) => {
        const mine = message.sender === 'CUSTOMER';
        const warning = message.kind === 'SAFETY';
        return (
          <li key={message.id} className={cn('rise flex', mine ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[85%] space-y-2 rounded-2xl px-4 py-2.5 text-sm sm:max-w-[70%]',
              mine ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm border bg-card',
              warning && 'border-destructive/50 bg-destructive/10')}>
              <span className="sr-only">{mine ? t('chat.you') : t('chat.assistant')}: </span>
              {warning ? (
                <div role="alert">
                  <p className="flex items-center gap-1.5 font-semibold text-destructive"><ShieldAlert className="size-4" aria-hidden />{t('diag.safetyTitle')}</p>
                  <p className="mt-1 whitespace-pre-line">{message.text}</p>
                </div>
              ) : message.text && <p className="whitespace-pre-line break-words">{!mine && !seen.has(message.id) ? <StreamedText text={message.text} /> : message.text}</p>}
              {message.images.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {message.images.map((image) => image.unavailable
                    ? <span key={image.id} className="rounded-md border border-dashed px-2 py-1 text-xs">{t('chat.photoUnavailable')}</span>
                    // eslint-disable-next-line @next/next/no-img-element
                    : <img key={image.id} src={fileUrl(image.url)} alt={t('chat.photoAlt')} className="size-24 rounded-md border object-cover" />)}
                </div>
              )}
              {message.audioUrl && <audio controls src={fileUrl(message.audioUrl)} aria-label={t('chat.voiceNote')} className="h-10 w-56 max-w-full" />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
