// Worklist tab
import { state, updateState } from '../../state.ts';
import { startAnalysis, onAnalysisProgress, saveResults } from '../../api.ts';
import type { CompletedJob, ProgressEvent, ScreeningResults } from '../../types.ts';

let unlistenProgress: (() => void) | null = null;

export function renderWorklistTab(container: HTMLElement): void {
  const overallProgress = getOverallProgress();
  const jobProgress = getJobProgress();

  container.innerHTML = `
    <div class="tab-content worklist-tab">
      <section class="input-section">
        <h3>Parallelization</h3>
        <div class="input-row">
          <label class="radio-label">
            <input type="radio" name="thread-sel" value="auto" ${state.threadSelection === 'auto' ? 'checked' : ''} />
            Auto (${state.systemThreadCount} threads)
          </label>
          <label class="radio-label">
            <input type="radio" name="thread-sel" value="manual" ${state.threadSelection === 'manual' ? 'checked' : ''} />
            Manual
          </label>
          <input type="number" id="manual-threads" value="${state.manualThreadCount}" min="1" max="${state.systemThreadCount * 2}"
            class="input-number input-small ${state.threadSelection === 'manual' ? '' : 'hidden'}" />
        </div>
      </section>

      <section class="input-section">
        <h3>Controls</h3>
        <div class="input-row">
          <button id="process-btn" class="btn btn-primary"
            ${state.worklist.length === 0 || state.isProcessing ? 'disabled' : ''}>
            Process
          </button>
          <button id="stop-btn" class="btn btn-danger"
            ${!state.isProcessing ? 'disabled' : ''}>
            Stop
          </button>
        </div>
      </section>

      ${state.isProcessing || state.currentProgress ? `
      <section class="input-section">
        <h3>Progress</h3>
        <div class="progress-section">
          <label>Overall: ${overallProgress.label}</label>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${overallProgress.pct}%"></div>
          </div>
          <label>Current: ${jobProgress.label}</label>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${jobProgress.pct}%"></div>
          </div>
          ${state.currentProgress ? `<div class="progress-message">${state.currentProgress.message}</div>` : ''}
        </div>
      </section>` : ''}

      <section class="input-section">
        <h3>Queued Jobs (${state.worklist.length})</h3>
        ${state.worklist.length === 0
          ? '<div class="file-placeholder">No jobs in queue. Load files in the Input tab and click "Add to Worklist".</div>'
          : `<table class="data-table">
              <thead><tr>
                <th>#</th><th>Template</th><th>Refs</th><th>Length Range</th><th>Method</th><th></th>
              </tr></thead>
              <tbody>
              ${state.worklist.map((job, i) => `
                <tr class="${state.isProcessing && i === state.currentJobIndex ? 'row-active' : ''}">
                  <td>${job.id}</td>
                  <td title="${job.templateFileName}">${truncate(job.templateFileName, 25)}</td>
                  <td>${job.referenceCount}</td>
                  <td>${job.params.min_oligo_length}&ndash;${job.params.max_oligo_length}</td>
                  <td>${methodLabel(job.params.method)}</td>
                  <td><button class="btn btn-small btn-danger remove-job-btn" data-index="${i}"
                    ${state.isProcessing && i === state.currentJobIndex ? 'disabled' : ''}>Remove</button></td>
                </tr>
              `).join('')}
              </tbody>
            </table>`}
      </section>

      <section class="input-section">
        <h3>Completed Jobs (${state.completedJobs.length})</h3>
        ${state.completedJobs.length === 0
          ? '<div class="file-placeholder">No completed jobs yet.</div>'
          : `<table class="data-table">
              <thead><tr>
                <th>#</th><th>Template</th><th>Refs</th><th>Lengths</th><th></th>
              </tr></thead>
              <tbody>
              ${state.completedJobs.map((cj, i) => `
                <tr class="${state.selectedJobIndex === i ? 'row-selected' : ''}">
                  <td>${cj.job.id}</td>
                  <td title="${cj.job.templateFileName}">${truncate(cj.job.templateFileName, 25)}</td>
                  <td>${cj.job.referenceCount}</td>
                  <td>${cj.job.params.min_oligo_length}&ndash;${cj.job.params.max_oligo_length}</td>
                  <td><button class="btn btn-small view-job-btn" data-index="${i}">View</button></td>
                </tr>
              `).join('')}
              </tbody>
            </table>`}
      </section>

      ${state.autoSaveError ? `<div class="error-msg">${state.autoSaveError}</div>` : ''}
    </div>
  `;

  bindWorklistEvents(container);
}

function bindWorklistEvents(container: HTMLElement): void {
  container.querySelectorAll('input[name="thread-sel"]').forEach((radio) => {
    radio.addEventListener('change', (e) => {
      updateState({ threadSelection: (e.target as HTMLInputElement).value as 'auto' | 'manual' });
    });
  });

  container.querySelector('#manual-threads')?.addEventListener('change', (e) => {
    const val = parseInt((e.target as HTMLInputElement).value, 10);
    if (!isNaN(val) && val > 0) updateState({ manualThreadCount: val });
  });

  container.querySelector('#process-btn')?.addEventListener('click', () => {
    startProcessing();
  });

  container.querySelector('#stop-btn')?.addEventListener('click', () => {
    updateState({ stopRequested: true });
  });

  container.querySelectorAll('.remove-job-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt((btn as HTMLElement).dataset.index ?? '0', 10);
      const worklist = [...state.worklist];
      worklist.splice(idx, 1);
      updateState({ worklist });
    });
  });

  container.querySelectorAll('.view-job-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt((btn as HTMLElement).dataset.index ?? '0', 10);
      selectCompletedJob(idx);
    });
  });
}

function selectCompletedJob(idx: number): void {
  const cj = state.completedJobs[idx];
  if (!cj) return;
  updateState({
    selectedJobIndex: idx,
    results: cj.results,
    viewCoverageThreshold: cj.results.params.coverage_threshold,
    differentialMode: cj.results.differential_enabled,
    currentTab: 'results',
  });
}

async function startProcessing(): Promise<void> {
  if (state.worklist.length === 0 || state.isProcessing) return;

  updateState({
    isProcessing: true,
    stopRequested: false,
    currentJobIndex: 0,
    worklistTotalAtStart: state.worklist.length,
    currentProgress: null,
  });

  // Listen for progress events
  unlistenProgress?.();
  const unlisten = await onAnalysisProgress((event: ProgressEvent) => {
    updateState({ currentProgress: event });
  });
  unlistenProgress = unlisten;

  await processNextJob();
}

async function processNextJob(): Promise<void> {
  if (state.currentJobIndex >= state.worklist.length || state.stopRequested) {
    finishProcessing();
    return;
  }

  const job = state.worklist[state.currentJobIndex];
  updateState({ statusMessage: `Processing job #${job.id}...` });

  try {
    // Override thread count from worklist controls
    const params = { ...job.params };
    params.thread_count = state.threadSelection;
    params.manual_threads = state.threadSelection === 'manual' ? state.manualThreadCount : null;

    const results: ScreeningResults = await startAnalysis({
      templatePath: job.templatePath,
      referencePath: job.referencePath,
      exclusivityPaths: job.exclusivityPaths,
      useDifferential: job.useDifferential,
      params,
    });

    // Auto-save if output folder is set
    if (job.outputFolder) {
      try {
        const sanitized = job.templateFileName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${job.outputFolder}/${sanitized}_${job.id}.json`;
        await saveResults(path, results);
      } catch (e) {
        updateState({ autoSaveError: `Auto-save failed: ${e}` });
      }
    }

    const completedJob: CompletedJob = { job, results };
    const worklist = [...state.worklist];
    worklist.splice(state.currentJobIndex, 1);

    const completedJobs = [...state.completedJobs, completedJob];
    const selectedIdx = completedJobs.length - 1;

    updateState({
      worklist,
      completedJobs,
      selectedJobIndex: selectedIdx,
      results,
      viewCoverageThreshold: results.params.coverage_threshold,
      differentialMode: results.differential_enabled,
      statusMessage: `Job #${job.id} completed`,
    });

    // Process next (currentJobIndex stays same since we removed the current)
    await processNextJob();
  } catch (e) {
    updateState({ statusMessage: `Job #${job.id} failed: ${e}` });
    finishProcessing();
  }
}

function finishProcessing(): void {
  unlistenProgress?.();
  unlistenProgress = null;
  updateState({
    isProcessing: false,
    stopRequested: false,
    currentProgress: null,
    statusMessage: 'Processing complete',
  });
}

function getOverallProgress(): { pct: number; label: string } {
  if (!state.isProcessing) return { pct: 0, label: '' };
  const completed = state.worklistTotalAtStart - state.worklist.length;
  const total = state.worklistTotalAtStart;
  const pct = total > 0 ? (completed / total) * 100 : 0;
  return { pct, label: `${completed}/${total} jobs` };
}

function getJobProgress(): { pct: number; label: string } {
  if (!state.currentProgress) return { pct: 0, label: '' };
  const p = state.currentProgress;
  const pct = p.total_lengths > 0 ? (p.lengths_completed / p.total_lengths) * 100 : 0;
  return {
    pct: Math.min(100, pct),
    label: `Length ${p.lengths_completed}/${p.total_lengths} completed`,
  };
}

function truncate(s: string, len: number): string {
  return s.length > len ? s.slice(0, len - 1) + '\u2026' : s;
}

function methodLabel(method: string): string {
  switch (method) {
    case 'none': return 'No Ambiguities';
    case 'fixed': return 'Fixed Amb.';
    case 'incremental': return 'Incremental';
    default: return method;
  }
}
