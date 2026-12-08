'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { LANGUAGES } from '@/lib/i18n/languages';
import { cn } from '@/lib/utils';
import { dealerService, type WalkInRequest } from '@/services/dealer';

const EMPTY = { name: '', email: '', phone: '', language: 'en', registrationNo: '', make: '', model: '', year: '' };
type Details = typeof EMPTY;

/** The same rules the server applies, checked here so the desk is told which box is wrong. */
const detailsSchema = z.object({
  name: z.string().trim().min(2, 'Full name: enter the customer’s name'),
  email: z.string().trim().toLowerCase().email('Email: enter a valid address'),
  phone: z.string().transform((v) => v.replace(/[\s-]/g, '')).pipe(z.string().regex(/^(\+91)?[6-9]\d{9}$/, 'Mobile number: enter 10 digits')),
  language: z.string(),
  registrationNo: z.string().transform((v) => v.replace(/[\s-]/g, '').toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/, 'Car number: use a format like MH12AB1234')),
  make: z.string().trim().min(2, 'Make: enter the manufacturer'),
  model: z.string().trim().min(1, 'Model: enter the model'),
  year: z.coerce.number().int().min(1990, 'Year: enter a valid year').max(new Date().getFullYear() + 1, 'Year: enter a valid year'),
});

const FIELDS: { key: keyof Details; label: string; type?: string; placeholder?: string }[] = [
  { key: 'name', label: 'Full name' },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'phone', label: 'Mobile number', type: 'tel' },
  { key: 'registrationNo', label: 'Car number', placeholder: 'e.g. MH12AB1234' },
  { key: 'make', label: 'Make', placeholder: 'e.g. Honda' },
  { key: 'model', label: 'Model', placeholder: 'e.g. City' },
  { key: 'year', label: 'Year', type: 'number' },
];

/** A customer arrives without a booking: pick their car, or take their details, and describe the problem. */
export function WalkInForm() {
  const client = useQueryClient();
  const [isNew, setIsNew] = useState(false);
  const [search, setSearch] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [details, setDetails] = useState<Details>(EMPTY);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const matches = useQuery({ queryKey: ['vehicle-search', search], queryFn: () => dealerService.vehicleSearch(search), enabled: !isNew && search.trim().length >= 3 });

  const create = useMutation({
    mutationFn: (input: WalkInRequest) => dealerService.createWalkIn(input),
    onSuccess: (result, input) => {
      const booked = result.status === 'PENDING' ? 'Walk-in registered. Waiting for the technician to check.' : 'Walk-in scheduled';
      const email = 'customer' in input ? input.customer.email : 'the customer';
      toast.success(result.invite === 'SENT' ? `${booked.replace(/\.$/, '')}. Invitation emailed to ${email}.` : booked);
      if (result.invite === 'FAILED') {
        toast.warning('Booked, but the invitation email could not be sent. Do not register the visit again: the customer can get the link with “Forgot password” on the sign-in page.');
      }
      ['appointments', 'walk-ins', 'bays', 'summary', 'approvals'].forEach((key) => client.invalidateQueries({ queryKey: [key] }));
      setText(''); setVehicleId(''); setSearch(''); setDetails(EMPTY);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setProblem('');
    if (!isNew) return create.mutate({ vehicleId, text });
    const parsed = detailsSchema.safeParse(details);
    if (!parsed.success) return setProblem(parsed.error.issues[0].message);
    const { name, email, phone, language, registrationNo, make, model, year } = parsed.data;
    create.mutate({ text, customer: { name, email, phone, language }, vehicle: { registrationNo, make, model, year } });
  };

  const ready = text.trim().length >= 5 && (isNew || Boolean(vehicleId));

  return (
    <form className="space-y-4 rounded-lg border bg-card p-5" noValidate onSubmit={submit}>
      <h2 className="text-xl font-semibold">Register a walk-in</h2>
      <div className="flex gap-2">
        {([[false, 'Existing car'], [true, 'New customer']] as const).map(([value, label]) => (
          <button key={label} type="button" aria-pressed={isNew === value} onClick={() => { setIsNew(value); setProblem(''); }}
            className={cn('rounded-md border px-3 py-1.5 text-sm', isNew === value ? 'border-primary bg-primary/10 font-medium' : 'text-muted-foreground hover:bg-muted')}>{label}</button>
        ))}
      </div>

      {isNew ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={`walkin-${f.key}`}>{f.label}</Label>
              <Input id={`walkin-${f.key}`} type={f.type ?? 'text'} placeholder={f.placeholder} value={details[f.key]}
                onChange={(e) => setDetails((d) => ({ ...d, [f.key]: e.target.value }))} />
            </div>
          ))}
          <div className="space-y-1.5">
            <Label htmlFor="walkin-language">Language</Label>
            <select id="walkin-language" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={details.language}
              onChange={(e) => setDetails((d) => ({ ...d, language: e.target.value }))}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="reg">Find the car by registration or model</Label>
          <Input id="reg" placeholder="e.g. MH12AB4821" value={search} onChange={(e) => { setSearch(e.target.value); setVehicleId(''); }} />
          {matches.data && !vehicleId && (
            <ul className="divide-y rounded-md border text-sm">
              {matches.data.map((v) => (
                <li key={v.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-muted" onClick={() => { setVehicleId(v.id); setSearch(`${v.registrationNo}, ${v.make} ${v.model}`); }}>
                  <span className="num font-medium">{v.registrationNo}</span> {v.make} {v.model} <span className="text-muted-foreground">({v.customer?.user.name})</span></button></li>
              ))}
              {matches.data.length === 0 && <li className="px-3 py-2 text-muted-foreground">No car found. Use New customer.</li>}
            </ul>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="walkin-text">What does the customer say is wrong?</Label>
        <Textarea id="walkin-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <Button type="submit" disabled={!ready || create.isPending}>{create.isPending ? 'Scheduling…' : 'Check and schedule'}</Button>
    </form>
  );
}
