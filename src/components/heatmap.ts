// Canvas-based heatmap renderer with viewport-based rendering
// for large templates that would exceed browser canvas size limits.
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

// AbortController to clean up container-level event listeners between re-renders
let heatmapAbort: AbortController | null = null;

/** Lay out annotations into rows, avoiding horizontal overlaps within a row. */
function layoutAnnotations(
  annotations: Annotation[],
  positionToCol: Map<number, number>,
): { annotation: Annotation; row: number }[] {
  const items: { annotation: Annotation; colStart: number; colEnd: number; row: number }[] = [];
  for (const ann of annotations) {
    let colStart = -1;
    let colEnd = -1;
    for (const [pos, col] of positionToCol) {
      if (pos >= ann.start && pos < ann.end) {
        if (colStart === -1 || col < colStart) colStart = col;
        if (colEnd === -1 || col > colEnd) colEnd = col;
      }
    }
    if (colStart === -1) continue;
    items.push({ annotation: ann, colStart, colEnd, row: 0 });
  }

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
  // Abort previous container-level listeners
  if (heatmapAbort) heatmapAbort.abort();
  heatmapAbort = new AbortController();
  const signal = heatmapAbort.signal;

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

  const fullVirtualWidth = ROW_LABEL_WIDTH + numPositions * cellWidth;
  const totalHeight =
    annotationAreaHeight +
    HEADER_HEIGHT +
    POSITION_ROW_HEIGHT +
    CELL_HEIGHT +
    lengths.length * CELL_HEIGHT +
    4;

  const dpr = window.devicePixelRatio || 1;

  // Viewport-based rendering: the canvas is sized to the visible area and
  // redrawn on scroll.  A spacer div extends the scrollable width so the
  // native scrollbar reflects the full virtual size.
  container.innerHTML = '';
  container.style.position = 'relative';

  const canvas = document.createElement('canvas');
  canvas.className = 'heatmap-canvas';
  canvas.style.position = 'sticky';
  canvas.style.left = '0';
  canvas.style.zIndex = '1';

  // Spacer: only provides the extra width for horizontal scrolling.
  // Uses negative margin-top so it doesn't add vertical space.
  const spacer = document.createElement('div');
  spacer.style.width = `${fullVirtualWidth}px`;
  spacer.style.height = '1px';
  spacer.style.marginTop = '-1px';
  spacer.style.pointerEvents = 'none';

  const tooltip = document.createElement('div');
  tooltip.className = 'heatmap-tooltip';
  tooltip.style.display = 'none';

  container.appendChild(canvas);
  container.appendChild(spacer);
  container.appendChild(tooltip);

  const nomatchOk = state.nomatchOkPercent / 100;
  const nomatchBad = state.nomatchBadPercent / 100;
  const activeMatches = searchMatches ?? [];

  const annOffset = annotationAreaHeight;
  const gridY = annOffset + HEADER_HEIGHT + POSITION_ROW_HEIGHT;

  /** Draw the visible portion of the heatmap based on current scroll position. */
  function draw() {
    const scrollLeft = container.scrollLeft;
    const viewportWidth = container.clientWidth;

    // Determine which columns are visible
    const colStart = Math.max(0, Math.floor((scrollLeft - ROW_LABEL_WIDTH) / cellWidth));
    const colEnd = Math.min(numPositions - 1, Math.ceil((scrollLeft + viewportWidth - ROW_LABEL_WIDTH) / cellWidth));

    // Canvas covers the viewport width, full content height
    const canvasWidth = viewportWidth;
    const canvasHeight = totalHeight;
    canvas.width = canvasWidth * dpr;
    canvas.height = canvasHeight * dpr;
    canvas.style.width = `${canvasWidth}px`;
    canvas.style.height = `${canvasHeight}px`;

    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    // Offset to translate virtual coordinates to canvas coordinates
    const offsetX = -scrollLeft;

    // ── Annotations layer ──────────────────────────────────
    for (const { annotation, row } of layoutItems) {
      let aColStart = -1;
      let aColEnd = -1;
      for (const [pos, col] of positionToCol) {
        if (pos >= annotation.start && pos < annotation.end) {
          if (aColStart === -1 || col < aColStart) aColStart = col;
          if (aColEnd === -1 || col > aColEnd) aColEnd = col;
        }
      }
      if (aColStart === -1) continue;

      const colorIdx = anns.indexOf(annotation) % ANNOTATION_COLORS.length;
      const color = ANNOTATION_COLORS[colorIdx];
      const y = row * (ANNOTATION_ROW_HEIGHT + ANNOTATION_GAP);
      const x1 = ROW_LABEL_WIDTH + aColStart * cellWidth + offsetX;
      const x2 = ROW_LABEL_WIDTH + (aColEnd + 1) * cellWidth - 1 + offsetX;
      const barWidth = x2 - x1;

      // Skip if entirely off screen
      if (x1 + barWidth < 0 || x1 > canvasWidth) continue;

      ctx.fillStyle = color;
      ctx.globalAlpha = 0.3;
      ctx.fillRect(x1, y, barWidth, ANNOTATION_ROW_HEIGHT);
      ctx.globalAlpha = 1.0;

      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(x1 + 0.5, y + 0.5, barWidth - 1, ANNOTATION_ROW_HEIGHT - 1);

      const arrow = annotation.direction === 'sense' ? '\u2192' : '\u2190';
      const label = `${arrow} ${annotation.name}`;
      ctx.fillStyle = color;
      ctx.font = `bold ${Math.min(11, ANNOTATION_ROW_HEIGHT - 4)}px sans-serif`;
      ctx.textAlign = 'left';
      const textX = x1 + 3;
      const textY = y + ANNOTATION_ROW_HEIGHT - 4;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x1, y, barWidth, ANNOTATION_ROW_HEIGHT);
      ctx.clip();
      ctx.fillText(label, textX, textY);
      ctx.restore();
    }

    // ── Position numbers ──────────────────────────────────
    ctx.fillStyle = '#aaa';
    ctx.font = `${Math.min(11, cellWidth - 1)}px monospace`;
    ctx.textAlign = 'center';
    for (let i = Math.max(0, colStart - 1); i <= colEnd; i++) {
      const pos = firstLength.positions[i].position;
      if (pos % 10 === 0 || i === 0) {
        const x = ROW_LABEL_WIDTH + i * cellWidth + cellWidth / 2 + offsetX;
        if (x > ROW_LABEL_WIDTH - cellWidth && x < canvasWidth + cellWidth) {
          ctx.fillText(String(pos + 1), x, annOffset + 12);
        }
      }
    }

    // ── Search highlights on base row ─────────────────────
    const baseY = annOffset + POSITION_ROW_HEIGHT;
    if (activeMatches.length > 0) {
      ctx.fillStyle = 'rgba(224, 160, 64, 0.35)';
      for (const match of activeMatches) {
        for (let pos = match.start; pos < match.end; pos++) {
          const col = positionToCol.get(pos);
          if (col !== undefined && col >= colStart && col <= colEnd) {
            const x = ROW_LABEL_WIDTH + col * cellWidth + offsetX;
            ctx.fillRect(x, baseY, cellWidth, CELL_HEIGHT);
          }
        }
      }
    }

    // ── Template bases ────────────────────────────────────
    for (let i = Math.max(0, colStart); i <= colEnd; i++) {
      const pos = firstLength.positions[i].position;
      if (pos < templateSeq.length) {
        const base = templateSeq[pos];
        const x = ROW_LABEL_WIDTH + i * cellWidth + cellWidth / 2 + offsetX;
        ctx.fillStyle = baseColor(base);
        ctx.font = `bold ${Math.min(12, cellWidth)}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(base, x, baseY + 14);
      }
    }

    // ── Heatmap rows ──────────────────────────────────────
    for (let rowIdx = 0; rowIdx < lengths.length; rowIdx++) {
      const length = lengths[rowIdx];
      const lengthResult: LengthResult | undefined = results.results_by_length[String(length)];
      if (!lengthResult) continue;

      const y = gridY + rowIdx * CELL_HEIGHT;

      // Row label — drawn at a fixed position (left side)
      ctx.fillStyle = '#ccc';
      ctx.font = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${length}bp`, ROW_LABEL_WIDTH - 6, y + CELL_HEIGHT / 2 + 4);

      // Cells — only visible columns
      for (let colIdx = Math.max(0, colStart); colIdx <= Math.min(colEnd, lengthResult.positions.length - 1); colIdx++) {
        const posResult = lengthResult.positions[colIdx];
        const x = ROW_LABEL_WIDTH + colIdx * cellWidth + offsetX;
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

    // ── Row label background (so labels don't overlap scrolled cells) ──
    // Draw a background rect behind the row labels area
    ctx.fillStyle = getComputedStyle(container).backgroundColor || '#1a1a2e';
    ctx.fillRect(0, 0, ROW_LABEL_WIDTH - 2, canvasHeight);

    // Redraw row labels on top of the background
    ctx.fillStyle = '#ccc';
    ctx.font = '11px monospace';
    ctx.textAlign = 'right';
    for (let rowIdx = 0; rowIdx < lengths.length; rowIdx++) {
      const length = lengths[rowIdx];
      const y = gridY + rowIdx * CELL_HEIGHT;
      ctx.fillText(`${length}bp`, ROW_LABEL_WIDTH - 6, y + CELL_HEIGHT / 2 + 4);
    }

    // Redraw position numbers that fall within the label area
    // (they shouldn't, but clearing them is cleaner)
  }

  // Initial draw
  draw();

  // Redraw on scroll
  let scrollRAF = 0;
  container.addEventListener('scroll', () => {
    if (scrollRAF) cancelAnimationFrame(scrollRAF);
    scrollRAF = requestAnimationFrame(draw);
  }, { signal });

  // ── Tooltip and click handling ────────────────────────
  function getHitPosition(e: MouseEvent): { col: number; row: number } | null {
    const scrollLeft = container.scrollLeft;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left + scrollLeft;
    const my = e.clientY - rect.top;
    const col = Math.floor((mx - ROW_LABEL_WIDTH) / cellWidth);
    const row = Math.floor((my - gridY) / CELL_HEIGHT);
    if (col >= 0 && col < numPositions && row >= 0 && row < lengths.length) {
      return { col, row };
    }
    return null;
  }

  canvas.addEventListener('mousemove', (e) => {
    const hit = getHitPosition(e);
    if (hit) {
      const length = lengths[hit.row];
      const lr = results.results_by_length[String(length)];
      if (lr && hit.col < lr.positions.length) {
        const pos = lr.positions[hit.col];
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
        const rect = canvas.getBoundingClientRect();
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
    const hit = getHitPosition(e);
    if (hit) {
      const length = lengths[hit.row];
      const lr = results.results_by_length[String(length)];
      if (lr && hit.col < lr.positions.length) {
        onCellClick(lr.positions[hit.col], length);
      }
    }
  });

  // Handle horizontal scroll with mousewheel
  container.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      container.scrollLeft += e.deltaY;
    }
  }, { passive: false, signal });
}
