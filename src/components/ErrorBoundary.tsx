import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught UI error:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#030408] px-6 text-[#F2F4F8]">
          <div className="max-w-md w-full liquid-glass rounded-2xl p-8 text-center">
            <h1 className="text-xl font-semibold tracking-tight mb-2 text-white">
              Something went wrong
            </h1>
            <p className="text-sm text-white/60 mb-6 leading-relaxed">
              Kora ran into an unexpected error. Refreshing the page usually resolves it.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2 text-sm font-medium rounded-xl bg-white text-[#080A10] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
