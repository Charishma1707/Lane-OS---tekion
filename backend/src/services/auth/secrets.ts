import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Six digits, for emailed verification codes. */
export const newOtp = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');
/** A long random string for invitation links. */
export const newToken = (): string => randomBytes(32).toString('hex');
/** Codes and tokens are stored only as hashes, so a database leak does not leak working links. */
export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
/** Constant-time comparison, so a wrong code takes as long to reject as a nearly right one. */
export const safeEqual = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
