// Results tab
import { state, updateState, recalculateCoverageThreshold, setStateField } from '../../state.ts';
import { openJsonDialog, saveJsonDialog, saveResults, loadResults } from '../../api.ts';
import { renderHeatmap } from '../heatmap.ts';
import { renderLegend } from '../legend.ts';
import { showDetailModal } from '../detail-modal.ts';
import { searchTemplate, type SearchMatch } from '../../utils/search.ts';
import type { PositionResult, Annotation } from '../../types.ts';

// Track whether the tab shell (controls/toolbar) is already rendered
// so we can skip rebuilding it when only the heatmap needs to change.
let shellRendered = false;
let currentResultsId: string | null = null;

// Search state
let searchQuery = '';
let searchMatches: SearchMatch[] = [];

export function renderResultsTab(container: HTMLElement): void {
  const hasResults = !!state.results;

  // Ensure annotations array exists (backwards compat with loaded files)
  if (hasResults && !state.results!.annotations) {
    state.results!.annotations = [];
  }

  // Build an identity string for the "structural" state that requires
  // a full HTML rebuild (different job selected, results loaded/cleared, etc.)
  const resultsId = hasResults
    ? `${state.selectedJobIndex}:${state.results!.template_length}:${state.completedJobs.length}`
    : 'none';

  // If the shell is already rendered for the same structural state,
  // just refresh the heatmap portion without rebuilding controls.
  if (shellRendered && resultsId === currentResultsId && hasResults) {
    refreshHeatmap(container);
    return;
  }

  currentResultsId = resultsId;
  shellRendered = false;

  // Reset search when switching results
  searchQuery = '';
  searchMatches = [];

  const lengths = hasResults
    ? Object.keys(state.results!.results_by_length)
        .map(Number)
        .sort((a, b) => a - b)
    : [];

  container.innerHTML = `
    <div class="tab-content results-tab">
      <div class="results-toolbar">
        <div class="toolbar-group">
          <button id="save-results-btn" class="btn btn-secondary" ${!hasResults ? 'disabled' : ''}>Save Results</button>
          <button id="load-results-btn" class="btn btn-secondary">Load Results</button>
        </div>
        <div class="toolbar-group">
          <label>Zoom</label>
          <input type="range" id="zoom-slider" min="0.3" max="2" step="0.1" value="${state.zoomLevel}" class="range-input" />
          <span id="zoom-label">${Math.round(state.zoomLevel * 100)}%</span>
        </div>
        ${hasResults ? `
        <div class="toolbar-group">
          <label>Job</label>
          <select id="job-select">
            ${state.completedJobs.map((cj, i) => `
              <option value="${i}" ${state.selectedJobIndex === i ? 'selected' : ''}>
                #${cj.job.id} - ${cj.job.templateFileName}
              </option>
            `).join('')}
          </select>
        </div>` : ''}
      </div>

      ${hasResults ? `
      <div class="results-controls">
        <div class="control-group">
          <h4>View Settings</h4>
          <div class="form-grid compact">
            <label>Coverage Threshold (%)</label>
            <input type="number" id="view-threshold" value="${state.viewCoverageThreshold}" min="1" max="100" step="0.5" class="input-number input-small" />
            <label>Green at (variants)</label>
            <input type="number" id="color-green" value="${state.colorGreenAt}" min="1" max="100" class="input-number input-small" />
            <label>Red at (variants)</label>
            <input type="number" id="color-red" value="${state.colorRedAt}" min="1" max="100" class="input-number input-small" />
            <label>No-match OK (%)</label>
            <input type="number" id="nm-ok" value="${state.nomatchOkPercent}" min="0" max="100" step="0.5" class="input-number input-small" />
            <label>No-match Bad (%)</label>
            <input type="number" id="nm-bad" value="${state.nomatchBadPercent}" min="0" max="100" step="0.5" class="input-number input-small" />
          </div>
        </div>

        ${state.results!.differential_enabled ? `
        <div class="control-group">
          <h4>Differential Mode</h4>
          <label class="checkbox-label">
            <input type="checkbox" id="diff-mode" ${state.differentialMode ? 'checked' : ''} />
            Show exclusivity colors
          </label>
          <div class="form-grid compact ${state.differentialMode ? '' : 'hidden'}" id="diff-controls">
            <label>Green at (mismatches)</label>
            <input type="number" id="diff-green" value="${state.diffGreenAt}" min="0" max="50" class="input-number input-small" />
            <label>Red at (mismatches)</label>
            <input type="number" id="diff-red" value="${state.diffRedAt}" min="0" max="50" class="input-number input-small" />
            <label>Ignore if &le; N seqs</label>
            <input type="number" id="diff-ignore" value="${state.diffIgnoreCount}" min="0" max="1000" class="input-number input-small" />
          </div>
        </div>` : ''}

        <div class="control-group">
          <h4>Search Sequence</h4>
          <div class="search-group">
            <input type="text" id="search-input" placeholder="DNA sequence..." class="input-text" value="" />
            <button id="search-btn" class="btn btn-small">Search</button>
            <button id="search-clear-btn" class="btn btn-small">Clear</button>
          </div>
          <div id="search-status" class="search-status"></div>
          <div id="search-results" class="search-results-panel"></div>
        </div>
      </div>

      <div id="annotations-container"></div>
      <div id="legend-container"></div>
      <div id="heatmap-container" class="heatmap-wrapper"></div>
      ` : `
      <div class="empty-results">
        <p>No results to display. Process jobs in the Worklist tab or load results from a file.</p>
      </div>
      `}
    </div>
  `;

  shellRendered = true;
  bindResultsEvents(container);

  if (hasResults) {
    renderAnnotationsList(container);
    renderLegend(container.querySelector('#legend-container')!);
    renderHeatmap(
      container.querySelector('#heatmap-container')!,
      lengths,
      (pos: PositionResult, length: number) => showDetailModal(pos, length),
      searchMatches,
      state.results!.annotations,
    );
  }
}

/** Redraw only the heatmap + legend, preserving scroll position and leaving controls untouched. */
function refreshHeatmap(tabContainer: HTMLElement): void {
  if (!state.results) return;

  const heatmapContainer = tabContainer.querySelector('#heatmap-container') as HTMLElement | null;
  const legendContainer = tabContainer.querySelector('#legend-container') as HTMLElement | null;
  if (!heatmapContainer || !legendContainer) return;

  const lengths = Object.keys(state.results.results_by_length)
    .map(Number)
    .sort((a, b) => a - b);

  // Save scroll position
  const savedScrollLeft = heatmapContainer.scrollLeft;

  renderLegend(legendContainer);
  renderHeatmap(
    heatmapContainer,
    lengths,
    (pos: PositionResult, length: number) => showDetailModal(pos, length),
    searchMatches,
    state.results.annotations ?? [],
  );

  // Restore scroll position
  heatmapContainer.scrollLeft = savedScrollLeft;
}

// Called when user leaves the results tab so next visit does a full build
export function invalidateResultsShell(): void {
  shellRendered = false;
  currentResultsId = null;
}

function renderAnnotationsList(tabContainer: HTMLElement): void {
  const container = tabContainer.querySelector('#annotations-container') as HTMLElement | null;
  if (!container || !state.results) return;

  const annotations = state.results.annotations ?? [];
  if (annotations.length === 0) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = `
    <div class="annotations-list">
      <div class="annotations-header">
        <span class="annotations-title">Annotations (${annotations.length})</span>
      </div>
      <div class="annotations-items">
        ${annotations.map((ann, i) => {
          const arrow = ann.direction === 'sense' ? '\u2192' : '\u2190';
          return `
            <span class="annotation-item">
              <span class="annotation-dir">${arrow}</span>
              <span class="annotation-name">${escapeHtml(ann.name)}</span>
              <span class="annotation-pos">${ann.start + 1}\u2013${ann.end}</span>
              <button class="annotation-delete" data-index="${i}" title="Remove annotation">\u00d7</button>
            </span>`;
        }).join('')}
      </div>
    </div>
  `;

  // Bind delete buttons
  container.querySelectorAll('.annotation-delete').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt((e.currentTarget as HTMLElement).dataset.index!, 10);
      if (!state.results || isNaN(idx)) return;
      state.results.annotations.splice(idx, 1);
      renderAnnotationsList(tabContainer);
      refreshHeatmap(tabContainer);
    });
  });
}

function runSearch(tabContainer: HTMLElement): void {
  if (!state.results) return;
  const input = tabContainer.querySelector('#search-input') as HTMLInputElement | null;
  if (!input) return;

  searchQuery = input.value;
  searchMatches = searchTemplate(state.results.template_sequence, searchQuery);

  const statusEl = tabContainer.querySelector('#search-status') as HTMLElement | null;
  const resultsEl = tabContainer.querySelector('#search-results') as HTMLElement | null;
  if (!statusEl || !resultsEl) return;

  const cleanQuery = searchQuery.replace(/\s/g, '').toUpperCase();
  if (cleanQuery.length === 0) {
    statusEl.textContent = '';
    resultsEl.innerHTML = '';
    refreshHeatmap(tabContainer);
    return;
  }

  statusEl.textContent = searchMatches.length === 0
    ? 'No matches found'
    : `${searchMatches.length} match${searchMatches.length > 1 ? 'es' : ''} found`;

  if (searchMatches.length > 0) {
    resultsEl.innerHTML = searchMatches.map((m, i) => {
      const arrow = m.direction === 'sense' ? '\u2192' : '\u2190';
      return `
        <div class="search-match-item">
          <span class="match-info">${arrow} ${m.start + 1}\u2013${m.end}</span>
          <button class="btn btn-small annotate-btn" data-match-index="${i}">Annotate</button>
        </div>`;
    }).join('');

    // Bind annotate buttons
    resultsEl.querySelectorAll('.annotate-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const idx = parseInt((e.currentTarget as HTMLElement).dataset.matchIndex!, 10);
        if (isNaN(idx) || !searchMatches[idx]) return;
        showAnnotateForm(tabContainer, searchMatches[idx]);
      });
    });
  } else {
    resultsEl.innerHTML = '';
  }

  refreshHeatmap(tabContainer);
}

function showAnnotateForm(tabContainer: HTMLElement, match: SearchMatch): void {
  const resultsEl = tabContainer.querySelector('#search-results') as HTMLElement | null;
  if (!resultsEl) return;

  // Check if form already exists
  const existing = resultsEl.querySelector('.annotation-form');
  if (existing) existing.remove();

  const form = document.createElement('div');
  form.className = 'annotation-form';
  form.innerHTML = `
    <div class="annotation-form-row">
      <input type="text" id="ann-name" placeholder="Annotation name..." class="input-text" />
      <select id="ann-direction">
        <option value="sense" ${match.direction === 'sense' ? 'selected' : ''}>\u2192 Sense</option>
        <option value="antisense" ${match.direction === 'antisense' ? 'selected' : ''}>\u2190 Antisense</option>
      </select>
      <button id="ann-add" class="btn btn-small btn-primary">Add</button>
      <button id="ann-cancel" class="btn btn-small">Cancel</button>
    </div>
  `;

  resultsEl.appendChild(form);

  const nameInput = form.querySelector('#ann-name') as HTMLInputElement;
  nameInput.focus();

  const addAnnotation = () => {
    const name = nameInput.value.trim();
    if (!name || !state.results) return;
    const direction = (form.querySelector('#ann-direction') as HTMLSelectElement).value;
    const annotation: Annotation = {
      name,
      start: match.start,
      end: match.end,
      direction,
    };
    state.results.annotations.push(annotation);
    form.remove();
    renderAnnotationsList(tabContainer);
    refreshHeatmap(tabContainer);
  };

  form.querySelector('#ann-add')!.addEventListener('click', addAnnotation);
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addAnnotation();
  });
  form.querySelector('#ann-cancel')!.addEventListener('click', () => form.remove());
}

function clearSearch(tabContainer: HTMLElement): void {
  searchQuery = '';
  searchMatches = [];
  const input = tabContainer.querySelector('#search-input') as HTMLInputElement | null;
  if (input) input.value = '';
  const statusEl = tabContainer.querySelector('#search-status') as HTMLElement | null;
  if (statusEl) statusEl.textContent = '';
  const resultsEl = tabContainer.querySelector('#search-results') as HTMLElement | null;
  if (resultsEl) resultsEl.innerHTML = '';
  refreshHeatmap(tabContainer);
}

function escapeHtml(s: string): string {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function bindResultsEvents(container: HTMLElement): void {
  container.querySelector('#save-results-btn')?.addEventListener('click', async () => {
    if (!state.results) return;
    const path = await saveJsonDialog();
    if (!path) return;
    try {
      await saveResults(path, state.results);
      updateState({ statusMessage: 'Results saved' });
    } catch (e) {
      updateState({ statusMessage: `Save failed: ${e}` });
    }
  });

  container.querySelector('#load-results-btn')?.addEventListener('click', async () => {
    const path = await openJsonDialog();
    if (!path) return;
    try {
      const results = await loadResults(path);
      // Ensure annotations array exists for backwards compat
      if (!results.annotations) results.annotations = [];
      shellRendered = false; // Force full rebuild for new data
      updateState({
        results,
        viewCoverageThreshold: results.params.coverage_threshold,
        differentialMode: results.differential_enabled,
        statusMessage: 'Results loaded',
      });
    } catch (e) {
      updateState({ statusMessage: `Load failed: ${e}` });
    }
  });

  // Zoom slider: update heatmap live without full re-render.
  // We directly mutate state.zoomLevel, update the label, and redraw the heatmap.
  const zoomSlider = container.querySelector('#zoom-slider') as HTMLInputElement | null;
  const zoomLabel = container.querySelector('#zoom-label') as HTMLElement | null;

  zoomSlider?.addEventListener('input', (e) => {
    const val = parseFloat((e.target as HTMLInputElement).value);
    state.zoomLevel = val;
    if (zoomLabel) zoomLabel.textContent = `${Math.round(val * 100)}%`;
    refreshHeatmap(container);
  });

  container.querySelector('#job-select')?.addEventListener('change', (e) => {
    const idx = parseInt((e.target as HTMLSelectElement).value, 10);
    const cj = state.completedJobs[idx];
    if (cj) {
      shellRendered = false; // Force full rebuild for different job
      updateState({
        selectedJobIndex: idx,
        results: cj.results,
        viewCoverageThreshold: cj.results.params.coverage_threshold,
        differentialMode: cj.results.differential_enabled,
      });
    }
  });

  container.querySelector('#view-threshold')?.addEventListener('change', (e) => {
    const val = parseFloat((e.target as HTMLInputElement).value);
    if (!isNaN(val)) {
      state.viewCoverageThreshold = val;
      recalculateCoverageThreshold();
      refreshHeatmap(container);
    }
  });

  // For color/diff settings: update state directly and redraw heatmap only.
  const numBindings: [string, keyof typeof state][] = [
    ['#color-green', 'colorGreenAt'],
    ['#color-red', 'colorRedAt'],
    ['#diff-green', 'diffGreenAt'],
    ['#diff-red', 'diffRedAt'],
    ['#diff-ignore', 'diffIgnoreCount'],
  ];

  for (const [sel, key] of numBindings) {
    container.querySelector(sel)?.addEventListener('change', (e) => {
      const val = parseInt((e.target as HTMLInputElement).value, 10);
      if (!isNaN(val)) {
        setStateField(key, val);
        refreshHeatmap(container);
      }
    });
  }

  const floatBindings: [string, keyof typeof state][] = [
    ['#nm-ok', 'nomatchOkPercent'],
    ['#nm-bad', 'nomatchBadPercent'],
  ];

  for (const [sel, key] of floatBindings) {
    container.querySelector(sel)?.addEventListener('change', (e) => {
      const val = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(val)) {
        setStateField(key, val);
        refreshHeatmap(container);
      }
    });
  }

  // Differential mode toggle: update state and redraw heatmap, toggle controls visibility
  container.querySelector('#diff-mode')?.addEventListener('change', (e) => {
    state.differentialMode = (e.target as HTMLInputElement).checked;
    const diffControls = container.querySelector('#diff-controls');
    if (diffControls) {
      diffControls.classList.toggle('hidden', !state.differentialMode);
    }
    refreshHeatmap(container);
  });

  // Search events
  const searchInput = container.querySelector('#search-input') as HTMLInputElement | null;
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runSearch(container);
  });
  container.querySelector('#search-btn')?.addEventListener('click', () => runSearch(container));
  container.querySelector('#search-clear-btn')?.addEventListener('click', () => clearSearch(container));
}
