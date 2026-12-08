'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useT } from '@/lib/i18n/I18nProvider';
import { customerService } from '@/services/customer';
import { technicianDirectory } from '@/services/technicians';
import type { Complaint } from '@/types';
import { BookingPanel } from './BookingPanel';
import { CHATS_KEY } from './ChatList';
import { ChatComposer, type ChatDraft } from './ChatComposer';
import { ChatThread } from './ChatThread';
import { DiagnosisPanel } from './DiagnosisPanel';
import { chatSteps } from './workSteps';
import { WorkingSteps } from '@/components/motion/WorkingSteps';

const PAGE = '/portal/complaint/new';
const PENDING = 'laneos-new-chat'; // id of a first message that has had no reply yet

const pending = {
  read: () => { try { return sessionStorage.getItem(PENDING); } catch { return null; } },
  write: (id: string) => { try { sessionStorage.setItem(PENDING, id); } catch { /* storage blocked */ } },
  clear: () => { try { sessionStorage.removeItem(PENDING); } catch { /* storage blocked */ } },
};

/**
 * "Report a problem" as a conversation. The address holds which chat is open (?complaint=…), so a refresh brings it
 * back from the database.
 */
export function IntakeChat() {
  const t = useT();
  const router = useRouter();
  const search = useSearchParams();
  const client = useQueryClient();
  const complaintId = search.get('complaint');
  // Set when the customer came from a technician's page: it stays in the address through the whole chat.
  const technicianId = search.get('technician');
  const withTechnician = technicianId ? `&technician=${encodeURIComponent(technicianId)}` : '';
  const technician = useQuery({ queryKey: ['technician', technicianId, 'en'], queryFn: () => technicianDirectory.detail(technicianId as string, 'en'), enabled: !!technicianId });

  const vehicles = useLiveQuery(['vehicles'], customerService.vehicles, false);
  const [chosen, setChosen] = useState(search.get('vehicle') ?? '');
  const vehicleId = chosen || vehicles.data?.[0]?.id || '';
  const chat = useQuery({ queryKey: ['complaint', complaintId], queryFn: () => customerService.complaint(complaintId as string), enabled: !!complaintId });
  const complaint = complaintId ? chat.data : undefined;
  const diagnosis = complaint?.diagnosis;
  const booked = diagnosis?.appointment;
  const [bookingFor, setBookingFor] = useState<string | null>(null);
  const [working, setWorking] = useState<string[] | null>(null);

  const end = useRef<HTMLDivElement>(null);
  // False once the customer has switched to another chat: a reply that arrives later must not pull them back.
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true; // set again on every mount: React mounts twice while developing
    return () => { shown.current = false; };
  }, []);
  const count = complaint?.messages.length ?? 0;
  useEffect(() => { if (count > 1) end.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, [count]);

  const open = (saved: Complaint) => {
    pending.clear();
    client.setQueryData(['complaint', saved.id], saved);
    if (shown.current) router.replace(`${PAGE}?complaint=${saved.id}${withTechnician}`);
  };

  // The page was refreshed while the first message was on its way: open that chat once it has been saved.
  const [interrupted] = useState(() => (complaintId ? null : pending.read()));
  const resumed = useQuery({
    queryKey: ['interrupted-chat', interrupted], queryFn: () => customerService.complaint(interrupted as string),
    enabled: !!interrupted && !complaintId, retry: 20, retryDelay: 3000,
  });
  useEffect(() => { if (resumed.data && !complaintId) open(resumed.data); }, [resumed.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async ({ text, photos, audio }: ChatDraft) => {
    const form = new FormData();
    let newId: string | undefined;
    if (!complaintId) {
      form.append('vehicleId', vehicleId);
      newId = pending.read() ?? crypto.randomUUID?.();
      if (newId) { pending.write(newId); form.append('chatId', newId); }
    }
    if (text) form.append(complaintId ? 'answer' : 'text', text);
    if (audio) form.append('audio', new File([audio], 'voice-note.webm', { type: audio.type || 'audio/webm' }));
    photos.forEach((photo) => form.append('images', photo));
    setWorking(chatSteps({ first: !complaintId, photos: photos.length > 0, voice: !!audio }));
    try {
      const { complaint: saved } = complaintId ? await customerService.answerComplaint(complaintId, form) : await customerService.submitComplaint(form);
      if (complaintId) client.setQueryData(['complaint', saved.id], saved);
      else open(saved);
      void client.invalidateQueries({ queryKey: CHATS_KEY }); // a new chat, or one that is now ready to book
    } catch (error) {
      toast.error((error as Error).message);
      // The chat may have moved on (a second tab, or a booking): show what is really saved.
      if (complaintId) await client.invalidateQueries({ queryKey: ['complaint', complaintId] });
      else if (newId) {
        const saved = await customerService.complaint(newId).catch(() => null);
        if (saved) open(saved);
      }
      throw error;
    } finally {
      setWorking(null);
    }
  };

  if (!complaintId && vehicles.data?.length === 0) {
    return <EmptyState title={t('chat.noCarTitle')} hint={t('chat.noCarHint')} action={<Button onClick={() => router.push('/portal/vehicles')}>{t('chat.myCars')}</Button>} />;
  }
  if (complaintId && !complaint) {
    if (!chat.isError) return (
      <div role="status" className="space-y-3">
        <div className="shimmer ml-auto h-12 w-2/3 rounded-2xl" /><div className="shimmer h-12 w-1/2 rounded-2xl" /><div className="shimmer h-40 rounded-2xl" />
        <span className="sr-only">{t('common.loading')}</span>
      </div>
    );
    return (
      <div role="alert" className="space-y-3">
        <p className="text-sm text-destructive">{t('chat.loadFailed')}</p>
        <Button variant="outline" onClick={() => chat.refetch()}>{t('common.tryAgain')}</Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {complaint ? (
        <>
          <p className="text-sm font-medium text-muted-foreground">{complaint.vehicle.make} {complaint.vehicle.model}, {complaint.vehicle.registrationNo}</p>
          <ChatThread messages={complaint.messages} />
        </>
      ) : (
        <div className="space-y-3">
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="vehicle">{t('chat.whichCar')}</Label>
            <Select value={vehicleId} onValueChange={setChosen}>
              <SelectTrigger id="vehicle"><SelectValue placeholder={t('chat.chooseCar')} /></SelectTrigger>
              <SelectContent>
                {vehicles.data?.map((v) => <SelectItem key={v.id} value={v.id}>{v.make} {v.model}, {v.registrationNo}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <p className="text-sm text-muted-foreground">{t('chat.start')}</p>
        </div>
      )}
      {working && <WorkingSteps steps={working.map((key) => t(key))} label={t('work.label')} />}
      <div ref={end} />

      {booked ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/50 p-4 text-sm">
          <CalendarCheck className="size-5 text-ok" aria-hidden />
          <p className="font-medium">{t('chat.booked')}</p>
          <Button asChild size="sm"><Link href={`/portal/appointments/${booked.id}`}>{t('chat.viewAppointment')}</Link></Button>
          <Button asChild size="sm" variant="outline"><Link href={PAGE}>{t('chat.newProblem')}</Link></Button>
        </div>
      ) : (
        <ChatComposer onSend={send} disabled={!complaintId && !vehicleId} initialText={search.get('text') ?? ''} />
      )}

      {complaint && diagnosis && (
        <>
          <DiagnosisPanel complaint={complaint} />
          {bookingFor === diagnosis.id ? (
            <BookingPanel diagnosisId={diagnosis.id} lowConfidence={!!diagnosis.followUpQuestion} technician={technician.data}
              onBooked={() => client.invalidateQueries({ queryKey: ['complaint', complaintId] })} />
          ) : !booked && (
            <Button size="lg" onClick={() => setBookingFor(diagnosis.id)}>{t('chat.bookNow')}</Button>
          )}
        </>
      )}
    </div>
  );
}
