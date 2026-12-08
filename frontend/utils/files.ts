/** True when a stored file's address points to a PDF (signed links carry a query string after the name). */
export function isPdfUrl(url?: string | null): boolean {
  return !!url && /\.pdf$/i.test(url.split('?')[0]);
}
