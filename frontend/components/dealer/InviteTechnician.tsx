'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, MailPlus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { AuthField } from '@/components/auth/AuthField';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { dealerService } from '@/services/dealer';

/** Starting list of skills. Technicians can add more in their own profile later. */
const SKILLS = ['BRAKES', 'ELECTRICAL', 'AC', 'GENERAL', 'TRANSMISSION', 'SUSPENSION', 'ALIGNMENT', 'ENGINE'];

/** Admin creates a technician account; the technician gets an emailed link to set a password. There is no public technician signup. */
export function InviteTechnician() {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [skills, setSkills] = useState<string[]>([]);
  const [error, setError] = useState('');

  const invite = useMutation({
    mutationFn: () => dealerService.inviteTechnician({ name: form.name, email: form.email, phone: form.phone || undefined, skills }),
    onSuccess: (r) => {
      toast.success(`Invitation sent to ${r.email}`);
      client.invalidateQueries({ queryKey: ['technicians'] });
      setForm({ name: '', email: '', phone: '' }); setSkills([]); setOpen(false);
    },
    onError: (e: Error) => setError(e.message),
  });
  const toggle = (skill: string) => setSkills((s) => (s.includes(skill) ? s.filter((x) => x !== skill) : [...s, skill]));

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); setError(''); }}>
      <DialogTrigger asChild><Button><MailPlus className="size-4" aria-hidden />Invite technician</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Invite a technician</DialogTitle><DialogDescription>They receive an email with a link to set their password. The link works for 7 days.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(''); if (skills.length === 0) return setError('Choose at least one skill'); invite.mutate(); }}>
          <AuthField label="Full name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <AuthField label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <AuthField label="Mobile (optional)" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <fieldset>
            <legend className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Skills</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {SKILLS.map((s) => (
                <button key={s} type="button" aria-pressed={skills.includes(s)} onClick={() => toggle(s)}
                  className={cn('rounded-full border px-3 py-1.5 text-xs font-medium transition-colors', skills.includes(s) ? 'border-primary bg-primary/10' : 'text-muted-foreground hover:text-foreground')}>{s.charAt(0) + s.slice(1).toLowerCase()}</button>
              ))}
            </div>
          </fieldset>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="h-11 w-full" disabled={invite.isPending}>{invite.isPending ? <Loader2 className="size-4 animate-spin" /> : 'Send invitation'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
