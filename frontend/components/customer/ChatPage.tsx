'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { customerService } from '@/services/customer';
import { ChatList, CHATS_KEY } from './ChatList';
import { IntakeChat } from './IntakeChat';

/**
 * The problem chat with the list of the customer's other chats beside it (folded away above it on a phone).
 * The open chat is keyed by its id: switching chats starts a fresh chat view, so a half-written message, chosen photos,
 * a voice note or an open booking form never move from one chat to another.
 */
export function ChatPage() {
  const t = useT();
  const activeId = useSearchParams().get('complaint');
  const count = useQuery({ queryKey: CHATS_KEY, queryFn: customerService.chats }).data?.length ?? 0;
  const [showList, setShowList] = useState(false);

  return (
    <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-6">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <button type="button" aria-expanded={showList} onClick={() => setShowList((v) => !v)}
          className="flex w-full items-center justify-between rounded-xl border bg-card px-3 py-2 text-sm font-medium lg:hidden">
          {t('chat.showChats', { n: count })}
          <ChevronDown className={cn('size-4 transition-transform', showList && 'rotate-180')} aria-hidden />
        </button>
        <ChatList activeId={activeId} className={cn('mt-3 lg:mt-0 lg:block', showList ? 'block' : 'hidden')} />
      </aside>
      <IntakeChat key={activeId ?? 'new'} />
    </div>
  );
}
