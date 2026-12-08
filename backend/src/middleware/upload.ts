import type { Request } from 'express';
import multer from 'multer';
import type { UploadedFile } from '../services/upload.service';

const MAX_FILE_BYTES = 8 * 1024 * 1024;

/** Files are kept in memory: they are validated, then written to storage and forwarded to the AI service. */
const uploader = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 6 } });

export const complaintUpload = uploader.fields([{ name: 'images', maxCount: 5 }, { name: 'audio', maxCount: 1 }]);
export const singleImageUpload = uploader.single('file');
/** Same uploader, named for what it is used for: one file of any allowed type in the "file" field. */
export const singleFileUpload = singleImageUpload;

/** The photos and voice note of a multipart complaint upload. */
export function filesOf(req: Request): { images: UploadedFile[]; audio?: UploadedFile } {
  const files = (req.files ?? {}) as Record<string, UploadedFile[]>;
  return { images: files.images ?? [], audio: files.audio?.[0] };
}

/** The one file of a single-file upload, if any. */
export function singleFile(req: Request): UploadedFile | undefined {
  return req.file as UploadedFile | undefined;
}
