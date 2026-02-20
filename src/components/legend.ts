// Heatmap legend component
import { state } from '../state.ts';
import { gradientLegendColors } from '../utils/colors.ts';

export function renderLegend(container: HTMLElement): void {
  const colors = gradientLegendColors(state.colorGreenAt, state.colorRedAt, 8);

  container.innerHTML = `
    <div class="legend">
      <div class="legend-section">
        <span class="legend-label">Variants needed:</span>
        <div class="legend-gradient">
          ${colors.map((c) => `
            <div class="legend-swatch" style="background:${c.color}" title="${c.value} variants">
              <span>${c.value}</span>
            </div>
          `).join('')}
        </div>
        <div class="legend-swatch legend-dark" title="No data">
          <span>?</span>
        </div>
      </div>
      ${state.differentialMode ? `
      <div class="legend-section">
        <span class="legend-label">Differential: green = specific (high MM), red = similar (low MM)</span>
      </div>` : ''}
    </div>
  `;
}
