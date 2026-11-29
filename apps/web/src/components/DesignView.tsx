import { Suspense } from 'react';
import type { BrandSummary } from '../lib/brandCatalog';
import { ErrorBoundary } from './ErrorBoundary';
import { lazyWithRetry } from '../lib/lazyWithRetry';

const OnboardingView = lazyWithRetry(() => import('./onboarding/OnboardingView'), 'onboarding');

interface DesignViewProps {
  workspaceId: string;
  brands: BrandSummary[];
  brandsLoading: boolean;
  resetSignal?: number;
  onSelectWorkspace: (workspaceId: string) => void;
  onPublishBrandToContext: (fileName: string, content: string) => void;
}

export function DesignView({
  workspaceId,
  brands,
  brandsLoading,
  resetSignal,
  onSelectWorkspace,
  onPublishBrandToContext,
}: DesignViewProps) {
  return (
    <ErrorBoundary resetKey={workspaceId} label="Design">
      <Suspense
        fallback={
          <div className="flex-1 h-full flex items-center justify-center bg-[var(--background)] text-[13px] text-[var(--muted-foreground)]">
            Loading design system…
          </div>
        }
      >
        <OnboardingView
          workspaceId={workspaceId}
          brands={brands}
          brandsLoading={brandsLoading}
          resetSignal={resetSignal}
          onSelectWorkspace={onSelectWorkspace}
          onPublishToContext={onPublishBrandToContext}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
