'use client';

import { AssistantScreen } from '@/components/assistant/AssistantScreen';
import { useAuthStore } from '@/store/auth';

export default function AssistantPage() {
  const user = useAuthStore((s) => s.user);
  return <AssistantScreen userName={user?.name} />;
}
