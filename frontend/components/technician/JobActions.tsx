'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, ClipboardCheck, MessageSquare, Package, Timer } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n/I18nProvider';
import { technicianService } from '@/services/technician';
import { FileDropZone } from '@/components/shared/FileDropZone';

type Panel = 'parts' | 'eta' | 'message' | null;
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : String(e));

/** The things a technician does besides moving the status: photos, reports, parts, time and messages. */
export function JobActions({ id, partOptions = [] }: { id: string; partOptions?: string[] }) {
  const t = useT();
  const client = useQueryClient();
  const [panel, setPanel] = useState<Panel>(null);
  const photo = useRef<HTMLInputElement>(null);
  const report = useRef<HTMLInputElement>(null);
  const [part, setPart] = useState({ partName: '', quantity: 1, reason: '' });
  const [minutes, setMinutes] = useState(30);
  const [reason, setReason] = useState('');
  const [text, setText] = useState('');

  const done = (message: string) => { toast.success(message); setPanel(null); client.invalidateQueries({ queryKey: ['tech-job', id] }); };
  const fail = (e: unknown) => toast.error(errorText(e));
  const upload = useMutation({ mutationFn: ({ file, kind }: { file: File; kind: 'photo' | 'report' }) => (kind === 'photo' ? technicianService.uploadPhoto(id, file) : technicianService.uploadReport(id, file, file.name)), onSuccess: () => done(t('tech.act.uploaded')), onError: fail });
  const parts = useMutation({ mutationFn: () => technicianService.requestParts(id, [part]), onSuccess: () => { setPart({ partName: '', quantity: 1, reason: '' }); done(t('tech.parts.sent')); client.invalidateQueries({ queryKey: ['extra-parts', id] }); }, onError: fail });
  const eta = useMutation({ mutationFn: () => technicianService.changeEta(id, minutes, reason), onSuccess: () => { setReason(''); done(t('tech.eta.updated')); }, onError: fail });
  const message = useMutation({ mutationFn: () => technicianService.message(id, text), onSuccess: () => { setText(''); done(t('tech.act.sent')); }, onError: fail });
  const pick = (kind: 'photo' | 'report') => (e: React.ChangeEvent<HTMLInputElement>) => { const file = e.target.files?.[0]; if (file) upload.mutate({ file, kind }); e.target.value = ''; };

  return (
    <>
      <FileDropZone accept="application/pdf,image/*" disabled={upload.isPending} onFiles={([file]) => upload.mutate({ file, kind: file.type === 'application/pdf' ? 'report' : 'photo' })} className="rounded-lg">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => photo.current?.click()} disabled={upload.isPending}><Camera className="size-4" aria-hidden />{t('tech.act.photo')}</Button>
        <Button variant="outline" onClick={() => report.current?.click()} disabled={upload.isPending}><ClipboardCheck className="size-4" aria-hidden />{t('tech.act.report')}</Button>
        <Button variant="outline" onClick={() => setPanel('parts')}><Package className="size-4" aria-hidden />{t('tech.act.parts')}</Button>
        <Button variant="outline" onClick={() => setPanel('eta')}><Timer className="size-4" aria-hidden />{t('tech.act.eta')}</Button>
        <Button variant="outline" onClick={() => setPanel('message')}><MessageSquare className="size-4" aria-hidden />{t('tech.act.message')}</Button>
      </div>
      </FileDropZone>
      <input ref={photo} type="file" accept="image/*" capture="environment" className="sr-only" aria-label={t('tech.act.photo')} onChange={pick('photo')} />
      <input ref={report} type="file" accept="application/pdf,image/*" className="sr-only" aria-label={t('tech.act.report')} onChange={pick('report')} />

      <Dialog open={panel === 'parts'} onOpenChange={(o) => !o && setPanel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('tech.parts.title')}</DialogTitle><DialogDescription className="sr-only">{t('tech.parts.title')}</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="part-name">{t('tech.parts.name')}</Label><Input id="part-name" list="part-options" autoComplete="off" value={part.partName} onChange={(e) => setPart({ ...part, partName: e.target.value })} />
              <datalist id="part-options">{partOptions.map((name) => <option key={name} value={name} />)}</datalist></div>
            <div><Label htmlFor="part-qty">{t('tech.parts.quantity')}</Label><Input id="part-qty" type="number" min={1} max={50} value={part.quantity} onChange={(e) => setPart({ ...part, quantity: Math.max(1, Number(e.target.value) || 1) })} /></div>
            <div><Label htmlFor="part-why">{t('tech.parts.reason')}</Label><Textarea id="part-why" value={part.reason} onChange={(e) => setPart({ ...part, reason: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={() => parts.mutate()} disabled={parts.isPending || !part.partName.trim() || part.reason.trim().length < 3}>{t('tech.parts.submit')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={panel === 'eta'} onOpenChange={(o) => !o && setPanel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('tech.eta.title')}</DialogTitle><DialogDescription className="sr-only">{t('tech.eta.title')}</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="eta-min">{t('tech.eta.add')}</Label><Input id="eta-min" type="number" min={5} max={1440} step={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 0)} /></div>
            <div><Label htmlFor="eta-why">{t('tech.eta.reason')}</Label><Textarea id="eta-why" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          </div>
          <DialogFooter><Button onClick={() => eta.mutate()} disabled={eta.isPending || minutes < 5 || reason.trim().length < 3}>{t('tech.eta.submit')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={panel === 'message'} onOpenChange={(o) => !o && setPanel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('tech.msg.title')}</DialogTitle><DialogDescription>{t('tech.msg.hint')}</DialogDescription></DialogHeader>
          <div><Label htmlFor="msg-text">{t('tech.msg.text')}</Label><Textarea id="msg-text" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <DialogFooter><Button onClick={() => message.mutate()} disabled={message.isPending || text.trim().length < 2}>{t('tech.act.message')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
