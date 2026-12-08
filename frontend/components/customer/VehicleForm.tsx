'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileUp, Loader2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { AuthField } from '@/components/auth/AuthField';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useT } from '@/lib/i18n/I18nProvider';
import { customerService, type VehicleReading } from '@/services/customer';
import { FileDropZone } from '@/components/shared/FileDropZone';

const FUELS = ['PETROL', 'DIESEL', 'CNG', 'ELECTRIC', 'HYBRID'];
const TRANSMISSIONS = ['MANUAL', 'AUTOMATIC', 'AMT', 'CVT', 'DCT'];
const thisYear = new Date().getFullYear();

function Select({ label, error, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</label>
      <select className="h-11 w-full rounded-lg border bg-card/60 px-3 text-[15px] outline-none focus:border-primary focus:ring-4 focus:ring-primary/15" {...props}>{children}</select>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** "Add a vehicle" dialog with every detail the service team uses. Only registration, make, model, year and mileage are required. */
export function VehicleForm({ trigger }: { trigger: React.ReactNode }) {
  const t = useT();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // Files that were read, kept with the vehicle only once the customer saves it.
  const [files, setFiles] = useState<{ file: File; type: VehicleReading['documentType'] }[]>([]);

  const schema = useMemo(() => z.object({
    registrationNo: z.string().trim().toUpperCase().regex(/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/, t('auth.errors.vehicle')),
    vin: z.string().trim().toUpperCase().refine((v) => v === '' || v.length === 17, '17 characters'),
    make: z.string().trim().min(2, t('auth.errors.make')),
    model: z.string().trim().min(1, t('auth.errors.model')),
    variant: z.string().trim(),
    year: z.coerce.number().int().min(1990, t('auth.errors.year')).max(thisYear + 1, t('auth.errors.year')),
    fuelType: z.string(), transmission: z.string(),
    odometerKm: z.coerce.number().int().min(0).max(1_000_000),
    insuranceProvider: z.string().trim(), insurancePolicyNo: z.string().trim(), insuranceExpires: z.string(), warrantyExpires: z.string(),
    lastServiceName: z.string().trim().max(80), lastServiceDate: z.string(),
  }), [t]);
  type Values = z.input<typeof schema>;
  const form = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { registrationNo: '', vin: '', make: '', model: '', variant: '', year: String(thisYear), fuelType: '', transmission: '', odometerKm: '0', insuranceProvider: '', insurancePolicyNo: '', insuranceExpires: '', warrantyExpires: '', lastServiceName: '', lastServiceDate: '' },
  });
  const { errors } = form.formState;

  const read = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return customerService.readVehicleDocument(body);
    },
    onSuccess: ({ documentType, fields }, file) => {
      for (const [name, value] of Object.entries(fields)) form.setValue(name as keyof Values, String(value), { shouldValidate: true });
      setFiles((before) => [...before, { file, type: documentType }]);
    },
  });
  const found = Object.keys(read.data?.fields ?? {}).length;

  /** Puts each document that was read into the new vehicle's library. The vehicle stays saved if this fails. */
  const keepFiles = async (vehicleId: string) => {
    try {
      for (const { file, type } of files) {
        const body = new FormData();
        body.append('file', file);
        body.append('type', type);
        await customerService.uploadVehicleDocument(vehicleId, body);
      }
    } catch {
      toast.warning(t('vehicle.doc.notSaved'));
    }
  };

  const create = useMutation({
    mutationFn: (v: z.output<typeof schema>) => customerService.createVehicle({ ...v, registrationNo: v.registrationNo.replace(/[\s-]/g, '') }),
    onSuccess: (vehicle) => {
      toast.success(t('vehicle.added', { name: `${vehicle.make} ${vehicle.model}` }));
      client.invalidateQueries({ queryKey: ['vehicles'] });
      void keepFiles(vehicle.id);
      form.reset();
      read.reset();
      setFiles([]);
      setOpen(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{t('vehicle.addTitle')}</DialogTitle><DialogDescription>{t('vehicle.addText')}</DialogDescription></DialogHeader>
        <form className="space-y-5" noValidate onSubmit={form.handleSubmit((v) => create.mutate(v))}>
          <FileDropZone accept="image/jpeg,image/png,image/webp,application/pdf" disabled={read.isPending} onFiles={([file]) => read.mutate(file)} className="rounded-xl border border-dashed p-4">
            <p className="text-sm font-medium">{t('vehicle.doc.title')} <span className="font-normal text-muted-foreground">({t('vehicle.optional')})</span></p>
            <p className="mt-1 text-sm text-muted-foreground">{t('vehicle.doc.hint')}</p>
            <Button type="button" variant="outline" className="mt-3" disabled={read.isPending} onClick={() => picker.current?.click()}>
              {read.isPending ? <><Loader2 className="size-4 animate-spin" />{t('vehicle.doc.reading')}</> : <><FileUp className="size-4" aria-hidden />{t('vehicle.doc.button')}</>}
            </Button>
            <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" aria-label={t('vehicle.doc.choose')}
              onChange={(e) => { const file = e.target.files?.[0]; if (file) read.mutate(file); e.target.value = ''; }} />
            {read.isError && <p role="alert" className="mt-3 text-sm text-destructive">{read.error.message}</p>}
            {read.isSuccess && <p role="status" className="mt-3 text-sm">{found ? t(found === 1 ? 'vehicle.doc.filledOne' : 'vehicle.doc.filled', { n: found }) : t('vehicle.doc.nothing')}</p>}
          </FileDropZone>
          <div className="grid gap-4 sm:grid-cols-2">
            <AuthField label={t('vehicle.registration')} placeholder="MH12AB1234" error={errors.registrationNo?.message} {...form.register('registrationNo')} />
            <AuthField label={t('vehicle.vin')} error={errors.vin?.message} {...form.register('vin')} />
            <AuthField label={t('vehicle.make')} placeholder="Toyota" error={errors.make?.message} {...form.register('make')} />
            <AuthField label={t('vehicle.model')} placeholder="Innova Crysta" error={errors.model?.message} {...form.register('model')} />
            <AuthField label={t('vehicle.variant')} placeholder="ZX" {...form.register('variant')} />
            <AuthField label={t('vehicle.year')} type="number" inputMode="numeric" error={errors.year?.message} {...form.register('year')} />
            <Select label={t('vehicle.fuel')} {...form.register('fuelType')}><option value="">{t('vehicle.select')}</option>{FUELS.map((f) => <option key={f} value={f}>{t(`vehicle.fuel.${f}`)}</option>)}</Select>
            <Select label={t('vehicle.transmission')} {...form.register('transmission')}><option value="">{t('vehicle.select')}</option>{TRANSMISSIONS.map((f) => <option key={f} value={f}>{t(`vehicle.trans.${f}`)}</option>)}</Select>
            <AuthField label={t('vehicle.mileage')} type="number" inputMode="numeric" error={errors.odometerKm?.message} {...form.register('odometerKm')} />
          </div>
          <fieldset className="rounded-xl border p-4">
            <legend className="px-2 text-sm font-medium">{t('vehicle.lastTitle')} <span className="font-normal text-muted-foreground">({t('vehicle.optional')})</span></legend>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              <AuthField label={t('vehicle.lastName')} error={errors.lastServiceName?.message} {...form.register('lastServiceName')} />
              <AuthField label={t('vehicle.lastDate')} type="date" {...form.register('lastServiceDate')} />
            </div>
          </fieldset>
          <fieldset className="rounded-xl border p-4">
            <legend className="px-2 text-sm font-medium">{t('vehicle.insuranceTitle')} <span className="font-normal text-muted-foreground">({t('vehicle.optional')})</span></legend>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              <AuthField label={t('vehicle.insuranceProvider')} {...form.register('insuranceProvider')} />
              <AuthField label={t('vehicle.policyNo')} {...form.register('insurancePolicyNo')} />
              <AuthField label={t('vehicle.insuranceExpires')} type="date" {...form.register('insuranceExpires')} />
              <AuthField label={t('vehicle.warrantyExpires')} type="date" {...form.register('warrantyExpires')} />
            </div>
          </fieldset>
          <Button type="submit" className="h-11 w-full rounded-lg" disabled={create.isPending}>
            {create.isPending ? <><Loader2 className="size-4 animate-spin" />{t('vehicle.adding')}</> : t('vehicle.add')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
