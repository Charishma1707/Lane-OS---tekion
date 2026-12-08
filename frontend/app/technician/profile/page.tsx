'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mic, Plus, Square, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/PageHeader';
import { TechnicianPhoto } from '@/components/shared/TechnicianPhoto';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { ApiError } from '@/lib/api';
import { LANGUAGES } from '@/lib/i18n/languages';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { technicianService, type TechnicianProfile } from '@/services/technician';
import { formatMinuteOfDay } from '@/utils/format';
import { FileDropZone } from '@/components/shared/FileDropZone';

const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
const toTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const fromTime = (value: string) => { const [h, m] = value.split(':').map(Number); return h * 60 + m; };

export default function ProfilePage() {
  const t = useT();
  const client = useQueryClient();
  const profile = useQuery({ queryKey: ['tech-profile'], queryFn: technicianService.profile });
  const skills = useQuery({ queryKey: ['tech-skills'], queryFn: technicianService.skills });
  const [form, setForm] = useState<TechnicianProfile | null>(null);
  const [spec, setSpec] = useState('');
  const [spoken, setSpoken] = useState('');
  const [heard, setHeard] = useState<{ text: string; suggestedSkills: string[] } | null>(null);
  const rec = useVoiceRecorder();
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : String(e));

  useEffect(() => { if (profile.data && !form) setForm(profile.data); }, [profile.data, form]);

  const save = useMutation({
    mutationFn: (f: TechnicianProfile) => technicianService.updateProfile({
      skills: f.skills, languages: f.languages, specializations: f.specializations, certifications: f.certifications, experienceYears: f.experienceYears, bio: f.bio ?? '',
      shiftStartMin: f.shiftStartMin, shiftEndMin: f.shiftEndMin,
    }),
    onSuccess: (p) => { setForm(p); toast.success(t('tech.profile.saved')); client.invalidateQueries({ queryKey: ['tech-profile'] }); },
    onError: fail,
  });
  const photo = useMutation({
    mutationFn: (file: File) => technicianService.uploadProfilePhoto(file),
    onSuccess: ({ photoUrl }) => { setForm((f) => f && { ...f, photoUrl }); toast.success(t('tech.profile.photoSaved')); client.invalidateQueries({ queryKey: ['tech-profile'] }); },
    onError: fail,
  });
  const describe = useMutation({ mutationFn: () => technicianService.describeSkills(spoken), onSuccess: setHeard, onError: fail });
  const voice = useMutation({ mutationFn: (audio: Blob) => technicianService.describeSkillsByVoice(audio), onSuccess: (r) => { setHeard(r); setSpoken(r.text); }, onError: fail });
  const { mutate: transcribe } = voice;
  useEffect(() => { if (rec.blob) transcribe(rec.blob); }, [rec.blob, transcribe]);

  if (!form) return <Skeleton className="h-96 w-full" />;
  const set = (patch: Partial<TechnicianProfile>) => setForm({ ...form, ...patch });
  const addSpec = (value: string) => { const v = value.trim(); if (v && !form.specializations.includes(v)) set({ specializations: [...form.specializations, v] }); };

  return (
    <>
      <PageHeader title={t('tech.profile.title')} description={t('tech.profile.subtitle')} actions={<Button onClick={() => save.mutate(form)} disabled={save.isPending}>{t('common.save')}</Button>} />
      <FileDropZone accept="image/jpeg,image/png,image/webp" disabled={photo.isPending} onFiles={([file]) => photo.mutate(file)} className="mb-6 rounded-lg">
      <section className="flex flex-wrap items-center gap-4 rounded-lg border bg-card p-4">
        <TechnicianPhoto name={form.name} url={form.photoUrl ?? null} />
        <div className="space-y-1">
          <Label htmlFor="profile-photo" className="font-semibold">{t('tech.profile.photo')}</Label>
          <p className="text-sm text-muted-foreground">{t('tech.profile.photoHint')}</p>
          <Input id="profile-photo" type="file" accept="image/jpeg,image/png,image/webp" disabled={photo.isPending}
            onChange={(e) => { const file = e.target.files?.[0]; if (file) photo.mutate(file); e.target.value = ''; }} />
        </div>
      </section>
      </FileDropZone>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <h2 className="font-semibold">{t('tech.profile.skills')}</h2><p className="text-sm text-muted-foreground">{t('tech.profile.skillsHint')}</p>
          <div className="flex flex-wrap gap-2">{skills.data?.map((s) => (
            <button key={s.code} type="button" aria-pressed={form.skills.includes(s.code)} onClick={() => set({ skills: toggle(form.skills, s.code) })}
              className={cn('rounded-full border px-3 py-1 text-sm transition-colors', form.skills.includes(s.code) ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>{s.name}</button>))}</div>

          <h3 className="pt-3 text-sm font-medium">{t('tech.profile.describe')}</h3><p className="text-sm text-muted-foreground">{t('tech.profile.describeHint')}</p>
          <Textarea value={spoken} onChange={(e) => setSpoken(e.target.value)} aria-label={t('tech.profile.describe')} />
          <div className="flex flex-wrap items-center gap-2">
            {rec.recording ? <Button variant="destructive" onClick={rec.stop}><Square className="size-4" aria-hidden />{t('tech.profile.stop')} ({rec.seconds}s)</Button>
              : <Button variant="outline" onClick={rec.start} disabled={!rec.supported || voice.isPending}><Mic className="size-4" aria-hidden />{t('tech.profile.speak')}</Button>}
            <Button variant="secondary" onClick={() => describe.mutate()} disabled={describe.isPending || spoken.trim().length < 3}>{t('tech.profile.suggested')}</Button>
            {rec.recording && <span role="status" className="text-sm text-destructive">{t('tech.profile.listening')}</span>}
          </div>
          {rec.error && <p role="alert" className="text-sm text-destructive">{rec.error}</p>}
          {heard && (
            <div className="rounded-md bg-muted/50 p-3 text-sm" role="status">
              <p className="text-muted-foreground">{t('tech.profile.heard')}: {heard.text}</p>
              {heard.suggestedSkills.length > 0 ? (<>
                <div className="mt-2 flex flex-wrap gap-1.5">{heard.suggestedSkills.map((c) => <Badge key={c}>{skills.data?.find((s) => s.code === c)?.name ?? c}</Badge>)}</div>
                <Button size="sm" className="mt-2" onClick={() => { set({ skills: Array.from(new Set([...form.skills, ...heard.suggestedSkills])) }); setHeard(null); }}>{t('tech.profile.apply')}</Button>
              </>) : (<><p className="mt-1">{t('tech.profile.noMatch')}</p>
                <Button size="sm" variant="outline" className="mt-2" onClick={() => { addSpec(heard.text.slice(0, 120)); setHeard(null); }}>{t('tech.profile.saveAsSpecialization')}</Button></>)}
            </div>)}
        </section>

        <section className="space-y-4 rounded-lg border bg-card p-4">
          <div><h2 className="mb-2 font-semibold">{t('tech.profile.languages')}</h2>
            <div className="flex flex-wrap gap-2">{LANGUAGES.map((l) => (
              <button key={l.code} type="button" aria-pressed={form.languages.includes(l.code)} onClick={() => set({ languages: toggle(form.languages, l.code) })}
                className={cn('rounded-full border px-3 py-1 text-sm', form.languages.includes(l.code) ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>{l.native}</button>))}</div></div>

          <div><h2 className="font-semibold">{t('tech.profile.specializations')}</h2><p className="mb-2 text-sm text-muted-foreground">{t('tech.profile.specializationsHint')}</p>
            <div className="mb-2 flex flex-wrap gap-1.5">{form.specializations.map((s) => (
              <Badge key={s} variant="secondary" className="gap-1">{s}<button type="button" aria-label={`Remove ${s}`} onClick={() => set({ specializations: form.specializations.filter((x) => x !== s) })}><X className="size-3" aria-hidden /></button></Badge>))}</div>
            <div className="flex gap-2"><Input value={spec} onChange={(e) => setSpec(e.target.value)} aria-label={t('tech.profile.specializations')} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSpec(spec); setSpec(''); } }} />
              <Button type="button" variant="outline" onClick={() => { addSpec(spec); setSpec(''); }}><Plus className="size-4" aria-hidden />{t('tech.profile.add')}</Button></div></div>

          <div><h2 className="mb-2 font-semibold">{t('tech.profile.certifications')}</h2>
            <div className="space-y-2">{form.certifications.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_5rem_auto] gap-2">
                <Input aria-label={t('tech.profile.certName')} placeholder={t('tech.profile.certName')} value={c.name} onChange={(e) => set({ certifications: form.certifications.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                <Input aria-label={t('tech.profile.certIssuer')} placeholder={t('tech.profile.certIssuer')} value={c.issuer ?? ''} onChange={(e) => set({ certifications: form.certifications.map((x, j) => (j === i ? { ...x, issuer: e.target.value } : x)) })} />
                <Input aria-label={t('tech.profile.certYear')} placeholder={t('tech.profile.certYear')} type="number" value={c.year ?? ''} onChange={(e) => set({ certifications: form.certifications.map((x, j) => (j === i ? { ...x, year: Number(e.target.value) || undefined } : x)) })} />
                <Button type="button" variant="ghost" size="icon" aria-label="Remove" onClick={() => set({ certifications: form.certifications.filter((_, j) => j !== i) })}><X className="size-4" aria-hidden /></Button>
              </div>))}
              <Button type="button" variant="outline" size="sm" onClick={() => set({ certifications: [...form.certifications, { name: '' }] })}><Plus className="size-4" aria-hidden />{t('tech.profile.add')}</Button></div></div>

          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="exp">{t('tech.profile.experience')}</Label><Input id="exp" type="number" min={0} max={60} value={form.experienceYears} onChange={(e) => set({ experienceYears: Math.max(0, Number(e.target.value) || 0) })} /></div>
            <div className="col-span-2"><Label htmlFor="bio">{t('tech.profile.bio')}</Label><Textarea id="bio" value={form.bio ?? ''} onChange={(e) => set({ bio: e.target.value })} /></div>
          </div>

          <div><h2 className="mb-2 font-semibold">{t('tech.profile.availability')}</h2>
            {/* Leave is set by the administrator, with days; there is no "off shift". */}
            <p className="text-sm text-muted-foreground">{t(form.status === 'ON_LEAVE' ? 'tech.profile.onLeave' : 'tech.profile.onShift')}</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div><Label htmlFor="ss">{t('tech.profile.shiftStart')}</Label><Input id="ss" type="time" value={toTime(form.shiftStartMin)} onChange={(e) => set({ shiftStartMin: fromTime(e.target.value) })} /></div>
              <div><Label htmlFor="se">{t('tech.profile.shiftEnd')}</Label><Input id="se" type="time" value={toTime(form.shiftEndMin)} onChange={(e) => set({ shiftEndMin: fromTime(e.target.value) })} /></div>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{formatMinuteOfDay(form.shiftStartMin)} – {formatMinuteOfDay(form.shiftEndMin)}</p>
          </div>
        </section>
      </div>
    </>
  );
}
