import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env';
import type { FileStorage } from '../../interfaces/fileStorage';

/** Development storage: files go to UPLOAD_DIR and are served from /uploads. Not durable on hosts with ephemeral disks. */
export class LocalFileStorage implements FileStorage {
  private readonly root = path.resolve(env.UPLOAD_DIR);

  private resolve(key: string): string {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error('Invalid storage key'); // blocks "../" tricks
    return full;
  }

  async put(key: string, data: Buffer, _mimeType?: string): Promise<void> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
  }

  async remove(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }

  async url(key: string): Promise<string> {
    return `${env.PUBLIC_API_URL}/uploads/${key.split('/').map(encodeURIComponent).join('/')}`;
  }
}
