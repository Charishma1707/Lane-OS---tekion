/** Where uploaded files live. The database keeps only the `key`; the bytes live behind this interface. */
export interface FileStorage {
  /** Save the bytes under `key` (for example "vehicles/<id>/<uuid>.pdf"). */
  put(key: string, data: Buffer, mimeType: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** A link the browser can open. Private storage returns a short-lived signed link. */
  url(key: string): Promise<string>;
}
