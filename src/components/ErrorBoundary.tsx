import { Component, type ReactNode } from 'react';

interface Props {
    children: ReactNode;
    fallbackTitle?: string;
}

interface State {
    hasError: boolean;
    error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, info: React.ErrorInfo) {
        console.error('[Clipnova] ErrorBoundary caught:', error, info.componentStack);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="error-boundary">
                    <div className="error-boundary__card">
                        <div className="error-boundary__icon">⚠️</div>
                        <h3 className="error-boundary__title">
                            {this.props.fallbackTitle || 'Something went wrong'}
                        </h3>
                        <p className="error-boundary__message">
                            {this.state.error?.message || 'An unexpected error occurred.'}
                        </p>
                        <div className="error-boundary__actions">
                            <button
                                className="error-boundary__btn error-boundary__btn--primary"
                                onClick={() => this.setState({ hasError: false, error: null })}
                            >
                                ↻ Try Again
                            </button>
                            <button
                                className="error-boundary__btn"
                                onClick={() => {
                                    if (this.state.error) {
                                        navigator.clipboard.writeText(
                                            `${this.state.error.message}\n\n${this.state.error.stack || ''}`
                                        );
                                    }
                                }}
                            >
                                📋 Copy Error
                            </button>
                        </div>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}
