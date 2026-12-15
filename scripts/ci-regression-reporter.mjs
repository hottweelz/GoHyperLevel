import { writeFileSync } from 'node:fs';

// Vitest's JSON reporter does not include unhandled errors or interruption state.
export default class CompletionReporter {
  onTestRunEnd(_modules, unhandledErrors, reason) {
    writeFileSync(process.env.REGRESSION_COMPLETION_FILE, JSON.stringify({ unhandledErrors: unhandledErrors.length, reason }));
  }
}
