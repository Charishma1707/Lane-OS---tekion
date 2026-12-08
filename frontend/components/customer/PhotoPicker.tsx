'use client';

import { ImagePlus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FileDropZone } from '@/components/shared/FileDropZone';
import { useT } from '@/lib/i18n/I18nProvider';

const MAX_PHOTOS = 5;
/** The same limits the server applies, checked here so the customer learns at once instead of after sending. */
const MAX_BYTES = 8 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function PhotoPicker({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<string[]>([]);

  const add = (picked: FileList | File[] | null) => {
    if (!picked) return;
    const found: string[] = [];
    const usable = Array.from(picked).filter((file) => {
      if (!PHOTO_TYPES.includes(file.type)) found.push(t('chat.photoWrongType', { name: file.name }));
      else if (file.size > MAX_BYTES) found.push(t('chat.photoTooLarge', { name: file.name }));
      else return true;
      return false;
    });
    setProblems(found);
    onChange([...files, ...usable].slice(0, MAX_PHOTOS));
    if (input.current) input.current.value = '';
  };

  return (
    <FileDropZone multiple disabled={files.length >= MAX_PHOTOS} onFiles={add} className="space-y-2">
      <Button type="button" variant="outline" onClick={() => input.current?.click()} disabled={files.length >= MAX_PHOTOS}>
        <ImagePlus className="size-4" aria-hidden />{t('chat.addPhotos', { n: files.length, max: MAX_PHOTOS })}
      </Button>
      {problems.length > 0 && (
        <ul role="alert" className="space-y-0.5 text-sm text-destructive">
          {problems.map((problem) => <li key={problem}>{problem}</li>)}
        </ul>
      )}
      <input ref={input} type="file" accept={PHOTO_TYPES.join(',')} multiple className="sr-only" aria-label={t('chat.choosePhotos')} onChange={(e) => add(e.target.files)} />
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={URL.createObjectURL(file)} alt={t('chat.selectedPhoto', { n: index + 1 })} className="size-20 rounded-md border object-cover" />
              <button type="button" aria-label={t('chat.removePhoto', { n: index + 1 })} onClick={() => onChange(files.filter((_, i) => i !== index))}
                className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-foreground text-background"><X className="size-3" /></button>
            </li>
          ))}
        </ul>
      )}
    </FileDropZone>
  );
}
