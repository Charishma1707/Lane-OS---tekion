import type { AssistantReply } from '@/services/assistant';

/** What the chat carries into "Report a problem" when the button under message `upTo` is used. */
export function reportText(messages: { role: 'user' | 'assistant'; text: string }[], upTo: number, intent?: AssistantReply['intent']): string {
  const said = messages.slice(0, upTo + 1).filter((m) => m.role === 'user').map((m) => m.text);
  // A handed-over complaint is just what the customer said last: the chat has no view of its own to add.
  if (intent === 'COMPLAINT') return (said.at(-1) ?? '').slice(0, 1500);
  return `${said.join('. ')}\n\nAssistant: ${messages[upTo]?.text ?? ''}`.slice(0, 1500);
}
