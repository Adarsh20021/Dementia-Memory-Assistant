/**
 * If a screen crashes, show a calm message with a way back instead of a blank
 * page. The first crash reloads the page by itself, because a patient may not
 * know what to do; a second one within a minute shows the message.
 */
import { Component, type ReactNode } from 'react';

const KEY = 'dma-last-crash-reload';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    try {
      const last = Number(sessionStorage.getItem(KEY) ?? 0);
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem(KEY, String(Date.now()));
      window.location.reload();
    } catch {
      /* storage unavailable: just show the message */
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto flex max-w-lg flex-col gap-5 p-6" role="alert">
        <h1 className="text-3xl">Let's try that again</h1>
        <p className="text-xl">This screen had a small problem. Nothing you saved is lost.</p>
        <button type="button" className="btn-primary text-xl" onClick={() => window.location.reload()}>
          Try again
        </button>
        <a className="btn-secondary text-xl" href="/">
          Go to the start
        </a>
      </main>
    );
  }
}
