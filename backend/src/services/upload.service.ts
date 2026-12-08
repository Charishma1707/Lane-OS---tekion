import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { BadRequestError, UpstreamError } from '../errors/AppError';
import type { FileStorage } from '../interfaces/fileStorage';

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export interface StoredFile {
  key: string; // where the file is in storage; saved with the row
  url: string; // the address kept in the older `url` column
  buffer: Buffer;
  mimeType: string;
  filename: string;
}

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const AUDIO_TYPES = new Set(['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3', 'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/x-m4a']);
const DOCUMENT_TYPES = new Set([...IMAGE_TYPES, 'application/pdf']);
const EXTENSION_BY_TYPE: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };

/** Checks uploads and puts them in object storage (see FileStorage). The database keeps only the key. */
export class UploadService {
  constructor(readonly storage: FileStorage) {}

  private validate(file: UploadedFile, allowed: Set<string>, refusal: string): void {
    const type = file.mimetype.split(';')[0];
    if (!allowed.has(type)) throw new BadRequestError(refusal);
  }

  private async save(file: UploadedFile, folder: string): Promise<StoredFile> {
    const type = file.mimetype.split(';')[0];
    const key = `${folder}/${randomUUID()}${EXTENSION_BY_TYPE[type] ?? path.extname(file.originalname).toLowerCase()}`;
    try {
      await this.storage.put(key, file.buffer, type);
    } catch (error) {
      console.error('File upload failed:', (error as Error).message);
      throw new UpstreamError('Your file could not be saved. Please try again.');
    }
    return { key, url: `/uploads/${key}`, buffer: file.buffer, mimeType: type, filename: file.originalname };
  }

  saveImage(file: UploadedFile, folder: string): Promise<StoredFile> {
    this.validate(file, IMAGE_TYPES, 'This photo type is not supported. Please use a JPG, PNG or WebP photo.');
    return this.save(file, folder);
  }

  /** A paper record: a photo or scan, or a PDF. */
  saveDocument(file: UploadedFile, folder: string): Promise<StoredFile> {
    this.validate(file, DOCUMENT_TYPES, 'Upload a PDF or a JPG, PNG or WebP photo.');
    return this.save(file, folder);
  }

  saveAudio(file: UploadedFile): Promise<StoredFile> {
    this.validate(file, AUDIO_TYPES, 'This voice note could not be used. Please record it again.');
    return this.save(file, 'audio');
  }
}
