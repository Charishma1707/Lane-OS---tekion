/** The language keys for what happens to one chat message, in order. Only what this message really involves. */
export function chatSteps({ first, photos, voice }: { first: boolean; photos: boolean; voice: boolean }): string[] {
  return [
    voice && 'work.listen', 'work.understand', first && 'work.vehicle', photos && 'work.photos',
    'work.history', 'work.knowledge', 'work.diagnose', 'work.service',
  ].filter((key): key is string => !!key);
}

export const BOOKING_STEPS = ['work.slots', 'work.schedule', 'work.recommendation'];
