import { Component, type ReactNode } from "react";

/**
 * If a screen breaks, this shows a way out instead of an empty window.
 * Notes are saved as they are typed, so closing the open tabs loses nothing.
 */
export class CrashScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid h-full place-items-center p-6">
        <div className="flex max-w-80 flex-col gap-3 rounded-tile border-2 border-ink bg-surface p-4 text-sm">
          <h1 className="font-display text-lg font-bold">Something went wrong</h1>
          <p>Your neotes are safe. Closing the open tabs usually fixes this.</p>
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem("neotes-open");
              location.reload();
            }}
            className="h-10 rounded-button border-2 border-ink bg-accent font-bold text-on-type"
          >
            Close the tabs and start again
          </button>
          <p className="text-xs opacity-75">{this.state.error.message}</p>
        </div>
      </div>
    );
  }
}

type PageCrashProps = { children: ReactNode; onClose: () => void };

/** Around the open neote, so one that breaks does not take the other neotes with it. */
export class PageCrash extends Component<PageCrashProps, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-4">
        <h2 className="font-display text-lg font-bold">This neote can't be opened</h2>
        <p>Something in it may be damaged. Nothing was deleted, and your other neotes still work.</p>
        <button
          type="button"
          onClick={this.props.onClose}
          className="h-10 rounded-button border-2 border-ink bg-todo px-3 font-bold text-on-type"
        >
          Close this neote
        </button>
      </div>
    );
  }
}
