'use client';

import { Suspense } from 'react';
import { ChatPage } from '@/components/customer/ChatPage';
import { PageHeader } from '@/components/shared/PageHeader';
import { useT } from '@/lib/i18n/I18nProvider';

export default function NewComplaintPage() {
  const t = useT();
  return (
    <>
      <PageHeader title={t('chat.title')} description={t('chat.subtitle')} />
      <Suspense><ChatPage /></Suspense>
    </>
  );
}
