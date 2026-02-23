// Types matching Rust serde structures

export type AnalysisMethodTag = 'none' | 'fixed' | 'incremental';

export interface PairwiseParams {
  match_score: number;
  mismatch_score: number;
  gap_open_penalty: number;
  gap_extend_penalty: number;
  max_mismatches: number;
}

export interface AnalysisParams {
  method: AnalysisMethod;
  pairwise: PairwiseParams;
  exclude_n: boolean;
  min_oligo_length: number;
  max_oligo_length: number;
  resolution: number;
  coverage_threshold: number;
  thread_count: ThreadCount;
}

export type AnalysisMethod =
  | { NoAmbiguities: null }
  | { FixedAmbiguities: number }
  | { Incremental: [number, number | null] };

export type ThreadCount = 'Auto' | { Fixed: number };

export interface Variant {
  sequence: string;
  count: number;
  percentage: number;
}

export interface WindowAnalysisResult {
  variants: Variant[];
  total_sequences: number;
  sequences_analyzed: number;
  no_match_count: number;
  variants_for_threshold: number;
  coverage_at_threshold: number;
  skipped: boolean;
  skip_reason: string | null;
}

export interface PositionResult {
  position: number;
  variants_needed: number;
  analysis: WindowAnalysisResult;
  exclusivity: ExclusivityResult | null;
}

export interface ExclusivityResult {
  total_sequences: number;
  no_match_count: number;
  mismatch_histogram: MismatchBucket[];
  min_mismatches: number | null;
}

export interface MismatchBucket {
  mismatches: number;
  count: number;
  example_name: string;
}

export interface LengthResult {
  oligo_length: number;
  positions: PositionResult[];
}

export interface Annotation {
  name: string;
  /** 0-indexed inclusive start position in the template */
  start: number;
  /** 0-indexed exclusive end position in the template */
  end: number;
  /** "sense" or "antisense" */
  direction: string;
}

export interface ScreeningResults {
  params: AnalysisParams;
  template_length: number;
  total_sequences: number;
  template_sequence: string;
  results_by_length: Record<string, LengthResult>;
  differential_enabled: boolean;
  exclusivity_sequence_count: number | null;
  annotations: Annotation[];
}

export interface ProgressEvent {
  current_length: number;
  current_position: number;
  total_positions: number;
  lengths_completed: number;
  total_lengths: number;
  message: string;
}

export interface TemplateInfo {
  name: string;
  sequence_length: number;
  file_name: string;
}

export interface ReferenceInfo {
  sequence_count: number;
  min_length: number;
  max_length: number;
  file_name: string;
}

export interface ExclusivityInfo {
  sequence_count: number;
  min_length: number;
  max_length: number;
  file_name: string;
}

// UI-only types

export interface ExclusivityFileEntry {
  path: string;
  fileName: string;
  sequenceCount: number;
  minLength: number;
  maxLength: number;
}

export interface WorklistJob {
  id: number;
  templateFileName: string;
  templatePath: string;
  referenceFileName: string;
  referencePath: string;
  useDifferential: boolean;
  exclusivityPaths: string[];
  exclusivityFileNames: string[];
  templateLength: number;
  referenceCount: number;
  exclusivityCount: number;
  params: AnalysisParamsRequest;
  outputFolder: string | null;
}

export interface AnalysisParamsRequest {
  method: string;
  fixed_ambiguities: number | null;
  incremental_pct: number | null;
  incremental_max_amb: number | null;
  match_score: number;
  mismatch_score: number;
  gap_open_penalty: number;
  gap_extend_penalty: number;
  max_mismatches: number;
  exclude_n: boolean;
  min_oligo_length: number;
  max_oligo_length: number;
  resolution: number;
  coverage_threshold: number;
  thread_count: string;
  manual_threads: number | null;
}

export interface CompletedJob {
  job: WorklistJob;
  results: ScreeningResults;
}

export interface WorkpackageImportResult {
  template_path: string;
  template_file_name: string;
  template_name: string;
  template_length: number;
  reference_path: string;
  reference_file_name: string;
  reference_count: number;
  exclusivity_paths: string[];
  exclusivity_file_names: string[];
  exclusivity_count: number;
  use_differential: boolean;
  params: AnalysisParamsRequest;
  output_folder: string;
}

export type Tab = 'input' | 'analysis' | 'worklist' | 'results';
export type MethodSelection = 'none' | 'fixed' | 'incremental';
export type ThreadSelection = 'auto' | 'manual';
