import { Suspense } from 'react';
import { DashboardClient } from '@/components/DashboardClient';

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-8 text-sm text-cyan-700 dark:text-cyan-200/80">
          Loading provider dashboard...
        </div>
      }
    >
      <DashboardClient />
    </Suspense>
  );
}
