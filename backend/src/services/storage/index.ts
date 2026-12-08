import { env } from '../../config/env';
import type { FileStorage } from '../../interfaces/fileStorage';
import { LocalFileStorage } from './localFileStorage';
import { SupabaseFileStorage } from './supabaseFileStorage';

/** Picks the storage from STORAGE_DRIVER, so moving from development to production is a configuration change only. */
export function createFileStorage(): FileStorage {
  return env.STORAGE_DRIVER === 'supabase' ? new SupabaseFileStorage() : new LocalFileStorage();
}
