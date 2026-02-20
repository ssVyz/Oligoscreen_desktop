// Variant detail modal window
import { state } from '../state.ts';
import { formatSequenceDisplay } from '../utils/format.ts';
import { baseColor } from '../utils/colors.ts';
import type { PositionResult } from '../types.ts';

let showReverseComplement = false;
let showCodonSpacing = true;

export function showDetailModal(posResult: PositionResult, length: number): void {
  if (!state.results) return;

  const results = state.results;
  const position = posResult.position;
  const templateOligo =
    position + length <= results.template_sequence.length
      ? results.template_sequence.slice(position, position + length)
      : '';

  // Remove existing modal
  document.querySelector('.modal-overlay')?.remove();

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  const modal = document.createElement('div');
  modal.className = 'modal-window';

  function render(): void {
    const displayTemplate = formatSequenceDisplay(templateOligo, showReverseComplement, showCodonSpacing);

    const noMatchPct =
      posResult.analysis.total_sequences > 0
        ? ((posResult.analysis.no_match_count / posResult.analysis.total_sequences) * 100).toFixed(1)
        : '0.0';

    let variantsHtml = '';
    let cumulative = 0;
    for (let i = 0; i < posResult.analysis.variants.length; i++) {
      const v = posResult.analysis.variants[i];
      cumulative += v.percentage;
      const isThreshold = i + 1 === posResult.variants_needed;
      const rowClass = isThreshold ? 'threshold-row' : '';
      const displaySeq = formatSequenceDisplay(v.sequence, showReverseComplement, showCodonSpacing);
      variantsHtml += `
        <tr class="${rowClass}">
          <td>${i + 1}</td>
          <td class="seq-cell">${colorizeSequence(displaySeq)}</td>
          <td>${v.count}</td>
          <td>${v.percentage.toFixed(1)}%</td>
          <td>${cumulative.toFixed(1)}%</td>
        </tr>`;
    }

    if (posResult.analysis.no_match_count > 0) {
      variantsHtml += `
        <tr class="nomatch-row">
          <td></td>
          <td>No match</td>
          <td>${posResult.analysis.no_match_count}</td>
          <td>${noMatchPct}%</td>
          <td></td>
        </tr>`;
    }

    // Exclusivity section
    let exclusivityHtml = '';
    if (posResult.exclusivity) {
      const excl = posResult.exclusivity;
      exclusivityHtml = `
        <div class="modal-section">
          <h4>Exclusivity Analysis</h4>
          <p>Total exclusivity sequences: ${excl.total_sequences}</p>
          ${excl.min_mismatches !== null
            ? `<p>Minimum mismatches: ${excl.min_mismatches}</p>`
            : '<p class="text-green">All exclusivity sequences: no match (fully specific)</p>'}
          <table class="data-table compact">
            <thead><tr><th>Mismatches</th><th>Count</th><th>Example</th></tr></thead>
            <tbody>
            ${excl.mismatch_histogram.map((b) => {
              const isNoMatch = b.mismatches === 4294967295; // u32::MAX
              const mmLabel = isNoMatch ? 'No match' : String(b.mismatches);
              const mmClass = isNoMatch ? 'text-green' : b.mismatches === 0 ? 'text-red' : b.mismatches <= 2 ? 'text-orange' : '';
              return `<tr>
                <td class="${mmClass}">${mmLabel}</td>
                <td>${b.count}</td>
                <td title="${b.example_name}">${b.example_name.length > 30 ? b.example_name.slice(0, 30) + '\u2026' : b.example_name}</td>
              </tr>`;
            }).join('')}
            </tbody>
          </table>
        </div>`;
    }

    modal.innerHTML = `
      <div class="modal-header">
        <h3>Position ${position + 1} Details</h3>
        <button class="modal-close-btn" id="modal-close">&times;</button>
      </div>
      <div class="modal-body">
        <div class="modal-info">
          <span>Position: <strong>${position + 1}</strong></span>
          <span>Oligo length: <strong>${length} bp</strong></span>
        </div>

        ${templateOligo ? `
        <div class="modal-template">
          <span class="label">Template oligo:</span>
          <span class="seq-display">${colorizeSequence(displayTemplate)}</span>
        </div>` : ''}

        ${posResult.analysis.skipped ? `
        <div class="warning-msg">This window was skipped: ${posResult.analysis.skip_reason ?? 'Unknown reason'}</div>
        ` : `
        <div class="modal-stats">
          <span>Total references: ${posResult.analysis.total_sequences}</span>
          <span>Matched: ${posResult.analysis.sequences_analyzed}</span>
          ${posResult.analysis.no_match_count > 0 ? `<span class="text-orange">No match: ${posResult.analysis.no_match_count}/${posResult.analysis.total_sequences} (${noMatchPct}%)</span>` : ''}
          <span>Variants for ${results.params.coverage_threshold.toFixed(0)}% coverage: ${posResult.variants_needed}</span>
          <span>Coverage at threshold: ${posResult.analysis.coverage_at_threshold.toFixed(1)}%</span>
        </div>

        <div class="modal-section">
          <div class="modal-section-header">
            <h4>Variants</h4>
            <div class="display-options">
              <label class="checkbox-label small">
                <input type="checkbox" id="detail-revcomp" ${showReverseComplement ? 'checked' : ''} />
                Reverse complement
              </label>
              <label class="checkbox-label small">
                <input type="checkbox" id="detail-codon" ${showCodonSpacing ? 'checked' : ''} />
                Codon spacing
              </label>
            </div>
          </div>
          <div class="variants-scroll">
            <table class="data-table compact variants-table">
              <thead><tr><th>#</th><th>Sequence</th><th>Count</th><th>%</th><th>Cumul.</th></tr></thead>
              <tbody>${variantsHtml}</tbody>
            </table>
          </div>
        </div>

        ${exclusivityHtml}
        `}
      </div>
    `;

    // Re-bind events after re-render
    modal.querySelector('#modal-close')?.addEventListener('click', () => {
      overlay.remove();
    });

    modal.querySelector('#detail-revcomp')?.addEventListener('change', (e) => {
      showReverseComplement = (e.target as HTMLInputElement).checked;
      render();
    });

    modal.querySelector('#detail-codon')?.addEventListener('change', (e) => {
      showCodonSpacing = (e.target as HTMLInputElement).checked;
      render();
    });
  }

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  render();
}

function colorizeSequence(seq: string): string {
  return seq
    .split('')
    .map((c) => {
      if (c === ' ') return ' ';
      const color = baseColor(c);
      return `<span style="color:${color}">${c}</span>`;
    })
    .join('');
}
