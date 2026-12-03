import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/** Catches render errors in a page so one broken chunk does not blank the whole shell. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('page failed to render', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div role="alert" className="rounded-2xl border border-red-500/50 bg-red-500/5 p-6 text-sm">
          <p className="font-medium">This page failed to load.</p>
          <p className="text-muted-foreground mt-1">Reload the page to try again.</p>
        </div>
      )
    }
    return this.props.children
  }
}
