import { Suspense } from 'react';
import { ErrorBoundary } from './ErrorBoundary';
import { lazyWithRetry } from '../lib/lazyWithRetry';

const OnboardingView = lazyWithRetry(() => import('./onboarding/OnboardingView'), 'onboarding');

interface DesignViewProps {
  workspaceId: string;
  onPublishBrandToContext: (fileName: string, content: string) => void;
}

export function DesignView({ workspaceId, onPublishBrandToContext }: DesignViewProps) {
  return (
    <ErrorBoundary resetKey={workspaceId} label="Design">
      <Suspense
        fallback={
          <div className="flex-1 h-full flex items-center justify-center bg-[#141415] text-[13px] text-[#85858b]">
            Loading design system…
          </div>
        }
      >
        <OnboardingView workspaceId={workspaceId} onPublishToContext={onPublishBrandToContext} />
      </Suspense>
    </ErrorBoundary>
  );
}
