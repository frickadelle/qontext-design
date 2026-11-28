import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { QButton } from './QButton';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  label?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[ErrorBoundary:${this.props.label ?? 'view'}]`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex-1 h-full flex items-center justify-center bg-[#141415] p-6">
        <div className="max-w-[440px] w-full rounded-[14px] border border-[rgba(237,237,237,0.08)] bg-[#19191b] p-6">
          <div className="flex items-center gap-2.5 text-[#ededed] font-semibold text-[15px] mb-2">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
            <span>Failed to load {this.props.label ?? 'this view'}</span>
          </div>
          <p className="text-[13px] text-[#85858b] mb-4">
            A new version may have just deployed. Reload the page to fetch the latest bundle.
          </p>
          <p className="text-[12px] font-mono text-rose-300/90 bg-[#0f0f10] border border-[rgba(237,237,237,0.08)] rounded-[8px] px-3 py-2 mb-4 break-words">
            {this.state.error.message || 'Unexpected rendering error'}
          </p>
          <div className="flex items-center gap-2">
            <QButton variant="primary" onClick={() => window.location.reload()}>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reload page</span>
            </QButton>
            <QButton variant="outline" onClick={() => this.setState({ error: null })}>
              Try again
            </QButton>
          </div>
        </div>
      </div>
    );
  }
}
