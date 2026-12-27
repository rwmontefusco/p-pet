/// <reference types="vite/client" />
declare const __APP_VERSION__: string;

interface ClaudeHot {
  snapshot(fn: () => unknown): void;
  ready(fn: (data: unknown) => void): void;
  data?: unknown;
}
interface Window {
  claude?: { hot?: ClaudeHot };
}
