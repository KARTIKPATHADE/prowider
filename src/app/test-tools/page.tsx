import { Suspense } from 'react';
import { TestToolsClient } from '@/components/TestToolsClient';

export default function TestToolsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-8 text-sm text-slate-500">
          Loading protected test tools...
        </div>
      }
    >
      <TestToolsClient />
    </Suspense>
  );
}
