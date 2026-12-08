'use client';

import { UploadCloud } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';

/** True when `file` fits an `accept` list such as "image/jpeg,image/png,.pdf" or "image/*" (the same words an <input accept> takes). */
export function fileMatches(file: File, accept?: string) {
  if (!accept) return true;
  return accept.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean).some((rule) => {
    if (rule.startsWith('.')) return file.name.toLowerCase().endsWith(rule);
    if (rule.endsWith('/*')) return file.type.toLowerCase().startsWith(rule.slice(0, -1));
    return file.type.toLowerCase() === rule;
  });
}

const carriesFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

/**
 * Lets people drag files from their computer onto a part of the page instead of using the file picker.
 * While a file is over the area it shows a "Drop to upload" message. Files of other types are turned away with a message,
 * and only the first file is passed on unless `multiple` is set. The normal Choose-file button keeps working beside it.
 */
export function FileDropZone({ onFiles, accept, multiple = false, disabled = false, className, children }: {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const t = useT();
  // dragging over a child fires leave on the parent first, so count enters and leaves instead of trusting one event
  const depth = useRef(0);
  const [over, setOver] = useState(false);

  const enter = (e: React.DragEvent) => {
    if (disabled || !carriesFiles(e)) return;
    e.preventDefault();
    depth.current += 1;
    setOver(true);
  };
  const leave = (e: React.DragEvent) => {
    if (disabled || !carriesFiles(e)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setOver(false);
  };
  const hover = (e: React.DragEvent) => { if (carriesFiles(e)) e.preventDefault(); };
  const drop = (e: React.DragEvent) => {
    if (!carriesFiles(e)) return;
    e.preventDefault(); // otherwise the browser opens the file in this tab and the page is lost
    depth.current = 0;
    setOver(false);
    if (disabled) return;
    const dropped = Array.from(e.dataTransfer.files);
    const fits = dropped.filter((f) => fileMatches(f, accept));
    if (fits.length === 0) { if (dropped.length) toast.error(t('common.dropWrongType')); return; }
    onFiles(multiple ? fits : fits.slice(0, 1));
  };

  return (
    <div className={cn('relative', className)} onDragEnter={enter} onDragOver={hover} onDragLeave={leave} onDrop={drop}>
      {children}
      {over && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-[inherit] border-2 border-dashed border-primary bg-primary/10 backdrop-blur-[1px]">
          <span className="inline-flex items-center gap-2 rounded-full bg-card px-4 py-2 text-sm font-medium text-primary shadow-soft"><UploadCloud className="size-4" />{t('common.dropToUpload')}</span>
        </div>
      )}
    </div>
  );
}
