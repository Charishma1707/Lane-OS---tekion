'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, FileText, Image as ImageIcon, Loader2, Search, ShieldCheck, Sparkles, Trash2, UploadCloud, Wrench } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { fileMatches } from '@/components/shared/FileDropZone';
import { ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { customerService } from '@/services/customer';
import { CUSTOMER_DOCUMENT_TYPES, DOCUMENT_TYPES, type DocumentDetails, type VehicleDocument, type VehicleDocumentType } from '@/types';

const MAX_BYTES = 8 * 1024 * 1024;
const kb = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const isImage = (d: VehicleDocument) => d.mimeType.startsWith('image/');
const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const km = (n: number) => `${n.toLocaleString('en-IN')} km`;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
type T = ReturnType<typeof useT>;

/** The refusal in the customer's language when the server says why (wrong car or model, wrong kind of paper, a repeat, could not read). */
function uploadError(error: Error, t: T) {
  const details = error instanceof ApiError ? (error.details as { reason?: string; found?: string; plate?: string; car?: string; title?: string } | undefined) : undefined;
  switch (details?.reason) {
    case 'WRONG_CAR': return t('docs.wrongCar', { found: details.found ?? '', plate: details.plate ?? '' });
    case 'NO_CAR_ID': return t('docs.noCarId');
    case 'NOT_READ': return t('docs.notRead');
    case 'WRONG_MODEL': return t('docs.wrongModel', { found: details.found ?? '', car: details.car ?? '' });
    case 'WRONG_KIND': return t('docs.wrongKind', { found: t(`docs.kind.${details.found}`) });
    case 'NOT_A_RECORD': return t('docs.notRecord');
    case 'DUPLICATE': return t('docs.duplicate', { title: details.title ?? '' });
    default: return error.message;
  }
}

/** What the customer is told after an upload: where it was filed, and what on the car was updated from it. */
function uploadedMessages(details: DocumentDetails | null | undefined, t: T) {
  if (!details) return [t('docs.uploaded')];
  const messages = [details.corrected ? t('docs.savedAs', { kind: t(`docs.kind.${details.kind}`), chosen: t(`docs.kind.${details.chosen}`) }) : t('docs.uploaded')];
  const changes = [
    details.updates.odometerKm ? `${t('docs.fact.odometer')} ${km(details.updates.odometerKm)}` : '',
    details.updates.warrantyExpires ? `${t('docs.fact.warrantyUntil')} ${day(details.updates.warrantyExpires)}` : '',
  ].filter(Boolean);
  if (changes.length) messages.push(t('docs.carUpdated', { changes: changes.join(', ') }));
  return messages;
}

/** On a document card: which of the car's identifiers the paper matched, and the facts read from it. */
function DocumentFacts({ details }: { details: DocumentDetails }) {
  const t = useT();
  const matched = details.checks.filter((c) => c.check !== 'KIND').map((c) => (c.check === 'VIN' ? t('docs.vinMatch') : c.value));
  const f = details.fields;
  const facts = ([
    ['date', f.date && day(f.date)], ['amount', f.amountInr && inr(f.amountInr)], ['odometer', f.odometerKm && km(f.odometerKm)],
    ['warrantyUntil', f.warrantyUntil && day(f.warrantyUntil)], ['garage', f.garage], ['work', f.work],
  ] as const).filter((x): x is readonly [typeof x[0], string] => !!x[1]);
  return (
    <div className="mt-3 space-y-2">
      {matched.length > 0 && (
        <p className="flex items-start gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>{t('docs.verified')}: {matched.join(', ')}</span>
        </p>
      )}
      {facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          {facts.map(([key, value]) => (
            <div key={key} className={cn('min-w-0', key === 'work' || key === 'garage' ? 'col-span-2' : '')}>
              <dt className="text-muted-foreground">{t(`docs.fact.${key}`)}</dt>
              <dd className={cn('font-medium', key === 'work' ? 'line-clamp-2' : 'truncate')} title={value}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** A vehicle's document library: upload, search, filter by type, preview, download and delete. Files live in object storage. */
export function DocumentLibrary({ vehicleId }: { vehicleId: string }) {
  const t = useT();
  const client = useQueryClient();
  const [type, setType] = useState<VehicleDocumentType | ''>('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<VehicleDocument | null>(null);
  const [toDelete, setToDelete] = useState<VehicleDocument | null>(null);

  useEffect(() => { const id = setTimeout(() => setDebounced(search), 300); return () => clearTimeout(id); }, [search]);
  const key = ['vehicle-docs', vehicleId, type, debounced];
  const docs = useQuery({ queryKey: key, queryFn: () => customerService.vehicleDocuments(vehicleId, { type: type || undefined, q: debounced || undefined }) });
  const summary = useQuery({ queryKey: ['vehicle-docs-summary', vehicleId], queryFn: () => customerService.vehicleDocumentSummary(vehicleId) });
  const refresh = () => { client.invalidateQueries({ queryKey: ['vehicle-docs', vehicleId] }); client.invalidateQueries({ queryKey: ['vehicle-docs-summary', vehicleId] }); };

  const remove = useMutation({
    mutationFn: (d: VehicleDocument) => customerService.deleteVehicleDocument(vehicleId, d.id),
    onMutate: async (d) => { // optimistic: the card disappears immediately, and comes back if the server refuses
      await client.cancelQueries({ queryKey: ['vehicle-docs', vehicleId] });
      const before = client.getQueryData<VehicleDocument[]>(key);
      client.setQueryData<VehicleDocument[]>(key, (old) => old?.filter((x) => x.id !== d.id));
      setToDelete(null);
      return { before };
    },
    onError: (error: Error, _d, ctx) => { client.setQueryData(key, ctx?.before); toast.error(error.message); },
    onSuccess: () => toast.success(t('docs.deleted')),
    onSettled: refresh,
  });

  const total = Object.values(summary.data ?? {}).reduce((a, b) => a + b, 0);
  return (
    <section aria-labelledby="docs-h" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="docs-h" className="text-xl font-semibold">{t('docs.title')}</h2><p className="text-sm text-muted-foreground">{t('docs.subtitle')}</p></div>
        <Button onClick={() => setUploading(true)}><UploadCloud className="size-4" aria-hidden />{t('docs.upload')}</Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('docs.search')} aria-label={t('docs.search')}
            className="h-10 w-full rounded-full border bg-card pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/15" />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('docs.type')}>
          {([['', t('docs.all'), total], ...DOCUMENT_TYPES.map((x) => [x, t(`docs.type.${x}`), summary.data?.[x] ?? 0] as const)] as const).map(([value, label, count]) => (
            <button key={value} onClick={() => setType(value as VehicleDocumentType | '')} aria-pressed={type === value}
              className={cn('rounded-full border px-3 py-1.5 text-xs font-medium transition-colors', type === value ? 'border-primary bg-primary/10 text-foreground' : 'text-muted-foreground hover:text-foreground')}>
              {label} <span className="num ml-0.5 opacity-60">{count}</span>
            </button>
          ))}
        </div>
      </div>

      {docs.isLoading && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>}
      {docs.isError && <p role="alert" className="text-sm text-destructive">{t('common.somethingWrong')} <button className="underline" onClick={() => docs.refetch()}>{t('common.tryAgain')}</button></p>}
      {docs.data?.length === 0 && (
        <div className="rounded-2xl border border-dashed p-10 text-center">
          <FileText className="mx-auto size-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">{debounced || type ? t('docs.noMatch') : t('docs.empty')}</p>
          {!debounced && !type && <><p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{t('docs.emptyHint')}</p><Button className="mt-4" onClick={() => setUploading(true)}>{t('docs.upload')}</Button></>}
        </div>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {docs.data?.map((d) => (
          <li key={d.id} className="lift group flex flex-col rounded-2xl border bg-card p-4">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">{isImage(d) ? <ImageIcon className="size-5" aria-hidden /> : <FileText className="size-5" aria-hidden />}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium" title={d.title}>{d.title}</p>
                <p className="text-xs text-muted-foreground">{t(`docs.type.${d.type}`)} · {kb(d.sizeBytes)} · {new Date(d.createdAt).toLocaleDateString()}</p>
                {d.details && <DocumentFacts details={d.details} />}
                {d.source !== 'UPLOAD' && <p className="mt-1 inline-flex items-center gap-1 text-xs text-primary">{d.source === 'ASSISTANT' ? <Sparkles className="size-3" aria-hidden /> : <Wrench className="size-3" aria-hidden />}{d.source === 'ASSISTANT' ? t('docs.fromAssistant') : t('docs.fromTechnician')}</p>}
              </div>
            </div>
            <div className="mt-4 flex gap-1.5 border-t pt-3">
              <Button size="sm" variant="ghost" onClick={() => setPreview(d)}><Eye className="size-4" aria-hidden />{t('docs.preview')}</Button>
              <Button size="sm" variant="ghost" asChild><a href={d.url} download={d.title} target="_blank" rel="noreferrer"><Download className="size-4" aria-hidden />{t('docs.download')}</a></Button>
              <Button size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" onClick={() => setToDelete(d)} aria-label={`${t('docs.delete')} ${d.title}`}><Trash2 className="size-4" aria-hidden /></Button>
            </div>
          </li>
        ))}
      </ul>

      <UploadDialog open={uploading} onOpenChange={setUploading} vehicleId={vehicleId} defaultType={type && CUSTOMER_DOCUMENT_TYPES.includes(type) ? type : 'SERVICE_REPORT'} onDone={refresh} />

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader><DialogTitle className="truncate">{preview?.title}</DialogTitle><DialogDescription>{preview && t(`docs.type.${preview.type}`)}</DialogDescription></DialogHeader>
          {preview && (isImage(preview)
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={preview.url} alt={preview.title} className="max-h-[70vh] w-full rounded-lg object-contain" />
            : preview.mimeType === 'application/pdf'
              ? <iframe src={preview.url} title={preview.title} className="h-[70vh] w-full rounded-lg border" />
              : <p className="text-sm text-muted-foreground">{t('docs.previewUnavailable')}</p>)}
        </DialogContent>
      </Dialog>

      <Dialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('docs.deleteTitle')}</DialogTitle><DialogDescription>{t('docs.deleteText')}</DialogDescription></DialogHeader>
          <p className="truncate rounded-lg bg-muted px-3 py-2 text-sm">{toDelete?.title}</p>
          <DialogFooter><Button variant="outline" onClick={() => setToDelete(null)}>{t('common.cancel')}</Button><Button variant="destructive" onClick={() => toDelete && remove.mutate(toDelete)}>{t('docs.delete')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function UploadDialog({ open, onOpenChange, vehicleId, defaultType, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; vehicleId: string; defaultType: VehicleDocumentType; onDone: () => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState<VehicleDocumentType>(defaultType);
  const [title, setTitle] = useState('');
  const [over, setOver] = useState(false);
  useEffect(() => { if (open) { setType(defaultType); setFile(null); setTitle(''); } }, [open, defaultType]);

  const pick = (f?: File) => {
    if (!f) return;
    if (!fileMatches(f, ACCEPT)) { toast.error(t('common.dropWrongType')); return; }
    if (f.size > MAX_BYTES) { toast.error(t('docs.tooBig')); return; }
    setFile(f);
  };
  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('file', file!); form.append('type', type); if (title.trim()) form.append('title', title.trim());
      return customerService.uploadVehicleDocument(vehicleId, form);
    },
    onSuccess: (saved) => { uploadedMessages(saved?.details, t).forEach((m) => toast.success(m)); onDone(); onOpenChange(false); },
    onError: (e: Error) => toast.error(uploadError(e, t)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('docs.upload')}</DialogTitle><DialogDescription>{t('docs.formats')}</DialogDescription></DialogHeader>
        <button type="button" onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}
          className={cn('flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors', over ? 'border-primary bg-primary/5' : 'hover:border-primary/60')}>
          <UploadCloud className="size-8 text-primary" aria-hidden />
          <span className="text-sm font-medium">{file ? file.name : t('docs.dropHere')}</span>
          {file && <span className="text-xs text-muted-foreground">{kb(file.size)}</span>}
        </button>
        <input ref={input} type="file" className="sr-only" aria-label={t('docs.upload')} accept={ACCEPT} onChange={(e) => pick(e.target.files?.[0])} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">{t('docs.type')}
            <select value={type} onChange={(e) => setType(e.target.value as VehicleDocumentType)} className="mt-1.5 h-11 w-full rounded-lg border bg-card px-3 text-[15px] normal-case tracking-normal text-foreground">
              {CUSTOMER_DOCUMENT_TYPES.map((x) => <option key={x} value={x}>{t(`docs.type.${x}`)}</option>)}
            </select>
          </label>
          <label className="space-y-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">{t('docs.name')}
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="mt-1.5 h-11 w-full rounded-lg border bg-card px-3 text-[15px] normal-case tracking-normal text-foreground" />
          </label>
        </div>
        <p className="text-sm text-muted-foreground">{t('docs.checkHint')}</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button disabled={!file || upload.isPending} onClick={() => upload.mutate()}>{upload.isPending ? <><Loader2 className="size-4 animate-spin" />{t('docs.checking')}</> : t('docs.upload')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
