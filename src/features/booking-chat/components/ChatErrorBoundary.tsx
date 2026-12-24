import { Component, type ReactNode } from 'react';

/** The chat is an extra: if it ever throws, it disappears and the page stays. */
export class ChatErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
