import { env } from '../../config/env';
import type { FileStorage } from '../../interfaces/fileStorage';

const SIGNED_URL_SECONDS = 3600;

/**
 * Production storage in a private Supabase Storage bucket.
 * Needs SUPABASE_URL, SUPABASE_SERVICE_KEY (server only) and SUPABASE_BUCKET (create it as a private bucket).
 * Downloads use short-lived signed links, so files are never publicly guessable.
 */
export class SupabaseFileStorage implements FileStorage {
  constructor(
    private readonly baseUrl = (env.SUPABASE_URL ?? '').replace(/\/$/, ''),
    private readonly serviceKey = env.SUPABASE_SERVICE_KEY ?? '',
    private readonly bucket = env.SUPABASE_BUCKET,
    private readonly http: typeof fetch = fetch,
  ) {
    if (!this.baseUrl || !this.serviceKey) throw new Error('STORAGE_DRIVER=supabase needs SUPABASE_URL and SUPABASE_SERVICE_KEY');
  }

  private headers(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.serviceKey}`, apikey: this.serviceKey, ...extra };
  }
  private objectUrl(key: string) {
    return `${this.baseUrl}/storage/v1/object/${this.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  async put(key: string, data: Buffer, mimeType: string): Promise<void> {
    const res = await this.http(this.objectUrl(key), {
      method: 'POST', headers: this.headers({ 'Content-Type': mimeType, 'x-upsert': 'true' }), body: new Uint8Array(data),
    });
    if (!res.ok) throw new Error(`Storage upload failed (${res.status})`);
  }

  async remove(key: string): Promise<void> {
    const res = await this.http(this.objectUrl(key), { method: 'DELETE', headers: this.headers() });
    if (!res.ok && res.status !== 404) throw new Error(`Storage delete failed (${res.status})`);
  }

  async url(key: string): Promise<string> {
    const signUrl = `${this.baseUrl}/storage/v1/object/sign/${this.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
    const res = await this.http(signUrl, { method: 'POST', headers: this.headers({ 'Content-Type': 'application/json' }), body: JSON.stringify({ expiresIn: SIGNED_URL_SECONDS }) });
    if (!res.ok) throw new Error(`Could not sign the download link (${res.status})`);
    const { signedURL } = (await res.json()) as { signedURL: string };
    return `${this.baseUrl}/storage/v1${signedURL}`;
  }
}
