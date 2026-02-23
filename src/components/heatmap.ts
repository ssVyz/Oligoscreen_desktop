// Canvas-based heatmap renderer
import { state } from '../state.ts';
import { positionColor, differentialPositionColor, baseColor } from '../utils/colors.ts';
import type { PositionResult, LengthResult, Annotation } from '../types.ts';
import type { SearchMatch } from '../utils/search.ts';

const ROW_LABEL_WIDTH = 60;
const HEADER_HEIGHT = 40;
const BASE_CELL_WIDTH = 14;
const CELL_HEIGHT = 20;
const POSITION_ROW_HEIGHT = 18;
const ANNOTATION_ROW_HEIGHT = 18;
const ANNOTATION_GAP = 2;

// Annotation color palette (cycled for multiple annotations)
const ANNOTATION_COLORS = [
  '#5b8af0', '#e07040', '#50c070', '#c060c0', '#e0c040', '#40b0b0',
];

/** Lay out annotations into rows, avoiding horizontal overlaps within a row. */
function layoutAnnotations(
  annotations: Annotation[],
  positionToCol: Map<number, number>,
): { annotation: Annotation; row: number }[] {
  const items: { annotation: Annotation; colStart: number; colEnd: number; row: number }[] = [];
  for (const ann of annotations) {
    // Find first and last column that fall within the annotation range
    let colStart = -1;
    let colEnd = -1;
    for (const [pos, col] of positionToCol) {
      if (pos >= ann.start && pos < ann.end) {
        if (colStart === -1 || col < colStart) colStart = col;
        if (colEnd === -1 || col > colEnd) colEnd = col;
      }
    }
    if (colStart === -1) continue; // annotation outside visible range
    items.push({ annotation: ann, colStart, colEnd, row: 0 });
  }

  // Greedy row assignment: for each item, find the first row where it doesn't overlap
  for (const item of items) {
    let row = 0;
    while (true) {
      const overlaps = items.some(
        (other) =>
          other !== item &&
          other.row === row &&
          other.colStart <= item.colEnd &&
          other.colEnd >= item.colStart,
      );
      if (!overlaps) break;
      row++;
    }
    item.row = row;
  }

  return items.map(({ annotation, row }) => ({ annotation, row }));
}

export function renderHeatmap(
  container: HTMLElement,
  lengths: number[],
  onCellClick: (pos: PositionResult, length: number) => void,
  searchMatches?: SearchMatch[],
  annotations?: Annotation[],
): void {
  if (!state.results || lengths.length === 0) {
    container.innerHTML = '<div class="file-placeholder">No data to display</div>';
    return;
  }

  const results = state.results;
  const templateSeq = results.template_sequence;
  const cellWidth = Math.round(BASE_CELL_WIDTH * state.zoomLevel);
  const firstLength = results.results_by_length[String(lengths[0])];
  if (!firstLength) return;

  const numPositions = firstLength.positions.length;

  // Build position→column lookup
  const positionToCol = new Map<number, number>();
  for (let i = 0; i < numPositions; i++) {
    positionToCol.set(firstLength.positions[i].position, i);
  }

  // Layout annotations
  const anns = annotations ?? [];
  const layoutItems = layoutAnnotations(anns, positionToCol);
  const annotationRows = layoutItems.length > 0
    ? Math.max(...layoutItems.map((it) => it.row)) + 1
    : 0;
  const annotationAreaHeight = annotationRows * (ANNOTATION_ROW_HEIGHT + ANNOTATION_GAP);

  const totalWidth = ROW_LABEL_WIDTH + numPositions * cellWidth;
  const totalHeight =
    annotationAreaHeight +
    HEADER_HEIGHT +
    POSITION_ROW_HEIGHT +
    CELL_HEIGHT +
    lengths.length * CELL_HEIGHT +
    4;

  const dpr = window.devicePixelRatio || 1;
  const canvas = document.createElement('canvas');
  canvas.width = totalWidth * dpr;
  canvas.height = totalHeight * dpr;
  canvas.style.width = `${totalWidth}px`;
  canvas.style.height = `${totalHeight}px`;
  canvas.className = 'heatmap-canvas';

  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  // ── Annotations layer ──────────────────────────────────
  for (const { annotation, row } of layoutItems) {
    let colStart = -1;
    let colEnd = -1;
    for (const [pos, col] of positionToCol) {
      if (pos >= annotation.start && pos < annotation.end) {
        if (colStart === -1 || col < colStart) colStart = col;
        if (colEnd === -1 || col > colEnd) colEnd = col;
      }
    }
    if (colStart === -1) continue;

    const colorIdx = anns.indexOf(annotation) % ANNOTATION_COLORS.length;
    const color = ANNOTATION_COLORS[colorIdx];
    const y = row * (ANNOTATION_ROW_HEIGHT + ANNOTATION_GAP);
    const x1 = ROW_LABEL_WIDTH + colStart * cellWidth;
    const x2 = ROW_LABEL_WIDTH + (colEnd + 1) * cellWidth - 1;
    const barWidth = x2 - x1;

    // Draw bar
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(x1, y, barWidth, ANNOTATION_ROW_HEIGHT);
    ctx.globalAlpha = 1.0;

    // Draw bar border
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(x1 + 0.5, y + 0.5, barWidth - 1, ANNOTATION_ROW_HEIGHT - 1);

    // Draw direction arrow and name
    const arrow = annotation.direction === 'sense' ? '\u2192' : '\u2190';
    const label = `${arrow} ${annotation.name}`;
    ctx.fillStyle = color;
    ctx.font = `bold ${Math.min(11, ANNOTATION_ROW_HEIGHT - 4)}px sans-serif`;
    ctx.textAlign = 'left';
    const textX = x1 + 3;
    const textY = y + ANNOTATION_ROW_HEIGHT - 4;
    // Clip text to bar width
    ctx.save();
    ctx.beginPath();
    ctx.rect(x1, y, barWidth, ANNOTATION_ROW_HEIGHT);
    ctx.clip();
    ctx.fillText(label, textX, textY);
    ctx.restore();
  }

  // Offset for annotation area
  const annOffset = annotationAreaHeight;

  // ── Position numbers ──────────────────────────────────
  ctx.fillStyle = '#aaa';
  ctx.font = `${Math.min(11, cellWidth - 1)}px monospace`;
  ctx.textAlign = 'center';
  for (let i = 0; i < numPositions; i++) {
    const pos = firstLength.positions[i].position;
    if (pos % 10 === 0 || i === 0) {
      const x = ROW_LABEL_WIDTH + i * cellWidth + cellWidth / 2;
      ctx.fillText(String(pos + 1), x, annOffset + 12);
    }
  }

  // ── Search highlights on base row ─────────────────────
  const baseY = annOffset + POSITION_ROW_HEIGHT;
  const activeMatches = searchMatches ?? [];
  if (activeMatches.length > 0) {
    ctx.fillStyle = 'rgba(224, 160, 64, 0.35)';
    for (const match of activeMatches) {
      for (let pos = match.start; pos < match.end; pos++) {
        const col = positionToCol.get(pos);
        if (col !== undefined) {
          const x = ROW_LABEL_WIDTH + col * cellWidth;
          ctx.fillRect(x, baseY, cellWidth, CELL_HEIGHT);
        }
      }
    }
  }

  // ── Template bases ────────────────────────────────────
  for (let i = 0; i < numPositions; i++) {
    const pos = firstLength.positions[i].position;
    if (pos < templateSeq.length) {
      const base = templateSeq[pos];
      const x = ROW_LABEL_WIDTH + i * cellWidth + cellWidth / 2;
      ctx.fillStyle = baseColor(base);
      ctx.font = `bold ${Math.min(12, cellWidth)}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(base, x, baseY + 14);
    }
  }

  // ── Heatmap rows ──────────────────────────────────────
  const gridY = annOffset + HEADER_HEIGHT + POSITION_ROW_HEIGHT;
  const nomatchOk = state.nomatchOkPercent / 100;
  const nomatchBad = state.nomatchBadPercent / 100;

  for (let rowIdx = 0; rowIdx < lengths.length; rowIdx++) {
    const length = lengths[rowIdx];
    const lengthResult: LengthResult | undefined = results.results_by_length[String(length)];
    if (!lengthResult) continue;

    const y = gridY + rowIdx * CELL_HEIGHT;

    // Row label
    ctx.fillStyle = '#ccc';
    ctx.font = '11px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${length}bp`, ROW_LABEL_WIDTH - 6, y + CELL_HEIGHT / 2 + 4);

    // Cells
    for (let colIdx = 0; colIdx < lengthResult.positions.length; colIdx++) {
      const posResult = lengthResult.positions[colIdx];
      const x = ROW_LABEL_WIDTH + colIdx * cellWidth;
      const variantCount = posResult.variants_needed;
      const noMatchFraction = posResult.analysis.total_sequences > 0
        ? posResult.analysis.no_match_count / posResult.analysis.total_sequences
        : 0;

      let color: string;
      if (state.differentialMode && posResult.exclusivity) {
        const excl = posResult.exclusivity;
        const effectiveMin = excl.min_mismatches !== null
          && (excl.total_sequences - excl.no_match_count) > state.diffIgnoreCount
          ? excl.min_mismatches
          : null;
        color = differentialPositionColor(
          effectiveMin,
          variantCount,
          noMatchFraction,
          state.diffGreenAt,
          state.diffRedAt,
          state.colorGreenAt,
          state.colorRedAt,
          nomatchOk,
          nomatchBad,
        );
      } else {
        color = positionColor(
          variantCount,
          noMatchFraction,
          state.colorGreenAt,
          state.colorRedAt,
          nomatchOk,
          nomatchBad,
        );
      }

      ctx.fillStyle = color;
      ctx.fillRect(x, y, cellWidth - 1, CELL_HEIGHT - 1);

      // Cell text (variant count)
      if (cellWidth >= 14 && variantCount > 0) {
        ctx.fillStyle = '#fff';
        ctx.font = `${Math.min(10, cellWidth - 3)}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(String(variantCount), x + cellWidth / 2, y + CELL_HEIGHT / 2 + 3);
      }
    }
  }

  // ── Tooltip and click handling ────────────────────────
  const tooltip = document.createElement('div');
  tooltip.className = 'heatmap-tooltip';
  tooltip.style.display = 'none';

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const col = Math.floor((mx - ROW_LABEL_WIDTH) / cellWidth);
    const row = Math.floor((my - gridY) / CELL_HEIGHT);

    if (col >= 0 && col < numPositions && row >= 0 && row < lengths.length) {
      const length = lengths[row];
      const lr = results.results_by_length[String(length)];
      if (lr && col < lr.positions.length) {
        const pos = lr.positions[col];
        const noMatchPct = pos.analysis.total_sequences > 0
          ? ((pos.analysis.no_match_count / pos.analysis.total_sequences) * 100).toFixed(1)
          : '0.0';
        let text = `Pos ${pos.position + 1}, ${length}bp: ${pos.variants_needed} variants, ${noMatchPct}% no-match`;
        if (state.differentialMode && pos.exclusivity) {
          const mm = pos.exclusivity.min_mismatches;
          text += `, min MM: ${mm !== null ? mm : 'all no-match'}`;
        }
        tooltip.textContent = text;
        tooltip.style.display = 'block';
        tooltip.style.left = `${e.clientX - rect.left + 12}px`;
        tooltip.style.top = `${e.clientY - rect.top - 24}px`;
        canvas.style.cursor = 'pointer';
        return;
      }
    }
    tooltip.style.display = 'none';
    canvas.style.cursor = 'default';
  });

  canvas.addEventListener('mouseleave', () => {
    tooltip.style.display = 'none';
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const col = Math.floor((mx - ROW_LABEL_WIDTH) / cellWidth);
    const row = Math.floor((my - gridY) / CELL_HEIGHT);

    if (col >= 0 && col < numPositions && row >= 0 && row < lengths.length) {
      const length = lengths[row];
      const lr = results.results_by_length[String(length)];
      if (lr && col < lr.positions.length) {
        onCellClick(lr.positions[col], length);
      }
    }
  });

  // Handle horizontal scroll with mousewheel
  container.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      container.scrollLeft += e.deltaY;
    }
  }, { passive: false });

  container.innerHTML = '';
  container.style.position = 'relative';
  container.appendChild(canvas);
  container.appendChild(tooltip);
}
