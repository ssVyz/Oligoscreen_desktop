// Bottom status bar
import { state } from '../state.ts';

export function renderStatusBar(container: HTMLElement): void {
  container.innerHTML = `
    <div class="status-bar">
      <span class="status-message">${state.statusMessage}</span>
      ${state.isProcessing && state.currentProgress
        ? `<span class="status-progress">${state.currentProgress.message}</span>`
        : ''}
      ${state.results
        ? `<span class="status-info">${state.results.template_length} bp template | ${state.results.total_sequences} references</span>`
        : ''}
    </div>
  `;
}
