import { Component, type ErrorInfo, type ReactNode } from 'react';
import { t } from '../content/strings';

/**
 * Catches an error thrown while a screen renders. Without it React unmounts the whole app
 * and the page goes blank. Shows the error (so it can be read on a phone) and a reload
 * button. Keyed by the route in AppShell, so moving to another screen clears it.
 */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="card flex flex-col gap-4 items-start" role="alert">
        <h2 className="h2">{t.common.crashed}</h2>
        <pre className="mono text-[13px] whitespace-pre-wrap break-words w-full text-muted">{String(error?.stack || error)}</pre>
        <button type="button" className="btn btn-coral" onClick={() => location.reload()}>{t.common.reload}</button>
      </div>
    );
  }
}
