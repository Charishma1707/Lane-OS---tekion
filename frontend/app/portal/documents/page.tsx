import { redirect } from 'next/navigation';

/** Every document now lives with its car (My vehicles, then the car's Documents tab), so old links go there. */
export default function DocumentsPage() {
  redirect('/portal/vehicles');
}
