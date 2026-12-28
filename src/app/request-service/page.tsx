import { Suspense } from 'react';
import { EnquiryFormClient } from '@/components/EnquiryFormClient';

export default function RequestServicePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-4 py-8 text-sm text-cyan-700 dark:text-cyan-200/80">
          Loading customer enquiry form...
        </div>
      }
    >
      <EnquiryFormClient />
    </Suspense>
  );
}
