// Analysis Setup tab
import { state, updateState } from '../../state.ts';
import type { MethodSelection } from '../../types.ts';

export function renderAnalysisTab(container: HTMLElement): void {
  container.innerHTML = `
    <div class="tab-content analysis-tab">
      <div class="analysis-columns">
        <div class="analysis-column">
          <section class="input-section">
            <h3>Pairwise Aligner Settings</h3>
            <div class="form-grid">
              <label>Match Score</label>
              <input type="number" id="match-score" value="${state.matchScore}" class="input-number" />
              <label>Mismatch Score</label>
              <input type="number" id="mismatch-score" value="${state.mismatchScore}" class="input-number" />
              <label>Gap Open Penalty</label>
              <input type="number" id="gap-open" value="${state.gapOpenPenalty}" class="input-number" />
              <label>Gap Extend Penalty</label>
              <input type="number" id="gap-extend" value="${state.gapExtendPenalty}" class="input-number" />
              <label>Max Mismatches</label>
              <input type="number" id="max-mismatches" value="${state.maxMismatches}" min="0" class="input-number" />
            </div>
          </section>

          <section class="input-section">
            <h3>Global Options</h3>
            <label class="checkbox-label">
              <input type="checkbox" id="exclude-n" ${state.excludeN ? 'checked' : ''} />
              Exclude N (fully ambiguous) positions
            </label>
          </section>
        </div>

        <div class="analysis-column">
          <section class="input-section">
            <h3>Analysis Method</h3>
            <div class="radio-group">
              <label class="radio-label">
                <input type="radio" name="method" value="none" ${state.methodSelection === 'none' ? 'checked' : ''} />
                No Ambiguities (exact variants only)
              </label>
              <label class="radio-label">
                <input type="radio" name="method" value="fixed" ${state.methodSelection === 'fixed' ? 'checked' : ''} />
                Fixed Ambiguities
              </label>
              <div class="sub-options ${state.methodSelection === 'fixed' ? '' : 'hidden'}">
                <label>Max ambiguities per variant</label>
                <input type="number" id="fixed-amb" value="${state.fixedAmbiguities}" min="1" max="20" class="input-number input-small" />
              </div>
              <label class="radio-label">
                <input type="radio" name="method" value="incremental" ${state.methodSelection === 'incremental' ? 'checked' : ''} />
                Incremental
              </label>
              <div class="sub-options ${state.methodSelection === 'incremental' ? '' : 'hidden'}">
                <label>Target coverage per step (%)</label>
                <input type="number" id="incremental-pct" value="${state.incrementalPct}" min="1" max="100" class="input-number input-small" />
                <label class="checkbox-label">
                  <input type="checkbox" id="incremental-limit-amb" ${state.incrementalLimitAmbiguities ? 'checked' : ''} />
                  Limit ambiguities
                </label>
                <div class="${state.incrementalLimitAmbiguities ? '' : 'hidden'}" id="incremental-amb-limit-row">
                  <label>Max ambiguities</label>
                  <input type="number" id="incremental-max-amb" value="${state.incrementalMaxAmbiguities}" min="0" max="50" class="input-number input-small" />
                </div>
              </div>
            </div>
          </section>

          <section class="input-section">
            <h3>Oligo Length Range</h3>
            <div class="form-grid">
              <label>Min Length</label>
              <input type="number" id="min-oligo" value="${state.minOligoLength}" min="5" max="100" class="input-number" />
              <label>Max Length</label>
              <input type="number" id="max-oligo" value="${state.maxOligoLength}" min="5" max="100" class="input-number" />
            </div>
          </section>

          <section class="input-section">
            <h3>Resolution &amp; Threshold</h3>
            <div class="form-grid">
              <label>Step Size</label>
              <input type="number" id="resolution" value="${state.resolution}" min="1" max="50" class="input-number" />
              <label>Coverage Threshold (%)</label>
              <input type="number" id="coverage-threshold" value="${state.coverageThreshold}" min="1" max="100" step="0.5" class="input-number" />
            </div>
          </section>
        </div>
      </div>
    </div>
  `;

  bindAnalysisEvents(container);
}

function bindAnalysisEvents(container: HTMLElement): void {
  // Numeric inputs
  const numBindings: [string, keyof typeof state][] = [
    ['#match-score', 'matchScore'],
    ['#mismatch-score', 'mismatchScore'],
    ['#gap-open', 'gapOpenPenalty'],
    ['#gap-extend', 'gapExtendPenalty'],
    ['#max-mismatches', 'maxMismatches'],
    ['#min-oligo', 'minOligoLength'],
    ['#max-oligo', 'maxOligoLength'],
    ['#resolution', 'resolution'],
    ['#fixed-amb', 'fixedAmbiguities'],
    ['#incremental-pct', 'incrementalPct'],
    ['#incremental-max-amb', 'incrementalMaxAmbiguities'],
  ];

  for (const [sel, key] of numBindings) {
    container.querySelector(sel)?.addEventListener('change', (e) => {
      const val = parseInt((e.target as HTMLInputElement).value, 10);
      if (!isNaN(val)) updateState({ [key]: val } as Partial<typeof state>);
    });
  }

  container.querySelector('#coverage-threshold')?.addEventListener('change', (e) => {
    const val = parseFloat((e.target as HTMLInputElement).value);
    if (!isNaN(val)) updateState({ coverageThreshold: val });
  });

  container.querySelector('#exclude-n')?.addEventListener('change', (e) => {
    updateState({ excludeN: (e.target as HTMLInputElement).checked });
  });

  container.querySelectorAll('input[name="method"]').forEach((radio) => {
    radio.addEventListener('change', (e) => {
      updateState({ methodSelection: (e.target as HTMLInputElement).value as MethodSelection });
    });
  });

  container.querySelector('#incremental-limit-amb')?.addEventListener('change', (e) => {
    updateState({ incrementalLimitAmbiguities: (e.target as HTMLInputElement).checked });
  });
}
