// Application state management with pub/sub
import type {
  Tab,
  MethodSelection,
  ThreadSelection,
  ExclusivityFileEntry,
  WorklistJob,
  CompletedJob,
  ProgressEvent,
  ScreeningResults,
  AnalysisParamsRequest,
} from './types.ts';

export interface AppState {
  // Navigation
  currentTab: Tab;

  // Input tab
  templatePath: string | null;
  templateFileName: string | null;
  templateName: string | null;
  templateLength: number | null;
  templateError: string | null;

  referencePath: string | null;
  referenceFileName: string | null;
  referenceCount: number | null;
  referenceMinLength: number | null;
  referenceMaxLength: number | null;
  referenceError: string | null;

  useDifferential: boolean;
  exclusivityFiles: ExclusivityFileEntry[];
  exclusivityError: string | null;

  outputFolder: string | null;

  // Analysis params
  methodSelection: MethodSelection;
  fixedAmbiguities: number;
  incrementalPct: number;
  incrementalLimitAmbiguities: boolean;
  incrementalMaxAmbiguities: number;
  matchScore: number;
  mismatchScore: number;
  gapOpenPenalty: number;
  gapExtendPenalty: number;
  maxMismatches: number;
  excludeN: boolean;
  minOligoLength: number;
  maxOligoLength: number;
  resolution: number;
  coverageThreshold: number;

  // Worklist
  threadSelection: ThreadSelection;
  manualThreadCount: number;
  systemThreadCount: number;
  worklist: WorklistJob[];
  completedJobs: CompletedJob[];
  nextJobId: number;
  isProcessing: boolean;
  stopRequested: boolean;
  currentJobIndex: number;
  worklistTotalAtStart: number;
  currentProgress: ProgressEvent | null;
  autoSaveError: string | null;

  // Results
  selectedJobIndex: number | null;
  results: ScreeningResults | null;
  zoomLevel: number;
  viewCoverageThreshold: number;
  colorGreenAt: number;
  colorRedAt: number;
  nomatchOkPercent: number;
  nomatchBadPercent: number;
  differentialMode: boolean;
  diffGreenAt: number;
  diffRedAt: number;
  diffIgnoreCount: number;

  // Status
  statusMessage: string;
}

export function createDefaultState(): AppState {
  return {
    currentTab: 'input',
    templatePath: null,
    templateFileName: null,
    templateName: null,
    templateLength: null,
    templateError: null,
    referencePath: null,
    referenceFileName: null,
    referenceCount: null,
    referenceMinLength: null,
    referenceMaxLength: null,
    referenceError: null,
    useDifferential: false,
    exclusivityFiles: [],
    exclusivityError: null,
    outputFolder: null,
    methodSelection: 'none',
    fixedAmbiguities: 1,
    incrementalPct: 50,
    incrementalLimitAmbiguities: false,
    incrementalMaxAmbiguities: 3,
    matchScore: 2,
    mismatchScore: -1,
    gapOpenPenalty: -2,
    gapExtendPenalty: -1,
    maxMismatches: 8,
    excludeN: true,
    minOligoLength: 18,
    maxOligoLength: 25,
    resolution: 1,
    coverageThreshold: 90,
    threadSelection: 'auto',
    manualThreadCount: 4,
    systemThreadCount: 4,
    worklist: [],
    completedJobs: [],
    nextJobId: 1,
    isProcessing: false,
    stopRequested: false,
    currentJobIndex: 0,
    worklistTotalAtStart: 0,
    currentProgress: null,
    autoSaveError: null,
    selectedJobIndex: null,
    results: null,
    zoomLevel: 1.0,
    viewCoverageThreshold: 95,
    colorGreenAt: 1,
    colorRedAt: 10,
    nomatchOkPercent: 5,
    nomatchBadPercent: 50,
    differentialMode: false,
    diffGreenAt: 5,
    diffRedAt: 0,
    diffIgnoreCount: 0,
    statusMessage: 'Ready',
  };
}

type Listener = () => void;
const listeners: Set<Listener> = new Set();
export let state: AppState = createDefaultState();

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function updateState(partial: Partial<AppState>): void {
  Object.assign(state, partial);
  for (const fn of listeners) fn();
}

/** Directly set a single state field without triggering listeners.
 *  Used for heatmap-only updates where the caller handles the redraw. */
export function setStateField<K extends keyof AppState>(key: K, value: AppState[K]): void {
  state[key] = value;
}

export function buildParamsRequest(): AnalysisParamsRequest {
  return {
    method: state.methodSelection,
    fixed_ambiguities: state.methodSelection === 'fixed' ? state.fixedAmbiguities : null,
    incremental_pct: state.methodSelection === 'incremental' ? state.incrementalPct : null,
    incremental_max_amb:
      state.methodSelection === 'incremental' && state.incrementalLimitAmbiguities
        ? state.incrementalMaxAmbiguities
        : null,
    match_score: state.matchScore,
    mismatch_score: state.mismatchScore,
    gap_open_penalty: state.gapOpenPenalty,
    gap_extend_penalty: state.gapExtendPenalty,
    max_mismatches: state.maxMismatches,
    exclude_n: state.excludeN,
    min_oligo_length: state.minOligoLength,
    max_oligo_length: state.maxOligoLength,
    resolution: state.resolution,
    coverage_threshold: state.coverageThreshold,
    thread_count: state.threadSelection,
    manual_threads: state.threadSelection === 'manual' ? state.manualThreadCount : null,
  };
}

// Recalculate variants_for_threshold for all positions using current view settings
export function recalculateCoverageThreshold(): void {
  if (!state.results) return;
  const threshold = state.viewCoverageThreshold;
  for (const key of Object.keys(state.results.results_by_length)) {
    const lengthResult = state.results.results_by_length[key];
    for (const pos of lengthResult.positions) {
      if (pos.analysis.skipped) continue;
      let cumulative = 0;
      let newNeeded = pos.analysis.variants.length;
      let newCoverage = 0;
      for (let i = 0; i < pos.analysis.variants.length; i++) {
        cumulative += pos.analysis.variants[i].percentage;
        if (cumulative >= threshold) {
          newNeeded = i + 1;
          newCoverage = cumulative;
          break;
        }
      }
      if (cumulative < threshold) {
        newCoverage = cumulative;
      }
      pos.analysis.variants_for_threshold = newNeeded;
      pos.analysis.coverage_at_threshold = newCoverage;
      pos.variants_needed = newNeeded;
    }
  }
  updateState({});
}
