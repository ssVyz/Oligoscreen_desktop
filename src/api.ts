// Tauri command wrappers
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open, save } from '@tauri-apps/plugin-dialog';
import type {
  TemplateInfo,
  ReferenceInfo,
  ExclusivityInfo,
  ScreeningResults,
  ProgressEvent,
  AnalysisParamsRequest,
  WorkpackageImportResult,
} from './types.ts';

export async function parseTemplateFile(path: string): Promise<TemplateInfo> {
  return invoke('parse_template_file', { path });
}

export async function parseReferenceFile(path: string): Promise<ReferenceInfo> {
  return invoke('parse_reference_file', { path });
}

export async function parseExclusivityFile(path: string): Promise<ExclusivityInfo> {
  return invoke('parse_exclusivity_file', { path });
}

export interface AnalysisRequestPayload {
  templatePath: string;
  referencePath: string;
  exclusivityPaths: string[];
  useDifferential: boolean;
  params: AnalysisParamsRequest;
}

export async function startAnalysis(request: AnalysisRequestPayload): Promise<ScreeningResults> {
  return invoke('start_analysis', {
    request: {
      template_path: request.templatePath,
      reference_path: request.referencePath,
      exclusivity_paths: request.exclusivityPaths,
      use_differential: request.useDifferential,
      params: request.params,
    },
  });
}

export async function saveResults(path: string, results: ScreeningResults): Promise<void> {
  return invoke('save_results', { path, results });
}

export async function loadResults(path: string): Promise<ScreeningResults> {
  return invoke('load_results', { path });
}

export async function getSystemThreadCount(): Promise<number> {
  return invoke('get_system_thread_count');
}

export function onAnalysisProgress(
  callback: (event: ProgressEvent) => void,
): Promise<UnlistenFn> {
  return listen<ProgressEvent>('analysis-progress', (event) => {
    callback(event.payload);
  });
}

// File dialog helpers

export async function openFastaDialog(): Promise<string | null> {
  const result = await open({
    multiple: false,
    filters: [
      { name: 'FASTA files', extensions: ['fasta', 'fas', 'fa', 'fna', 'ffn', 'faa', 'frn', 'txt'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return result as string | null;
}

export async function openJsonDialog(): Promise<string | null> {
  const result = await open({
    multiple: false,
    filters: [
      { name: 'JSON files', extensions: ['json'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return result as string | null;
}

export async function saveJsonDialog(): Promise<string | null> {
  const result = await save({
    defaultPath: 'screening_results.json',
    filters: [
      { name: 'JSON files', extensions: ['json'] },
    ],
  });
  return result;
}

export async function openFolderDialog(): Promise<string | null> {
  const result = await open({
    directory: true,
    multiple: false,
  });
  return result as string | null;
}

// Workpackage helpers

export async function saveWorkpackageDialog(defaultName?: string): Promise<string | null> {
  const result = await save({
    defaultPath: defaultName ?? 'workpackage.json',
    filters: [{ name: 'Workpackage files', extensions: ['json'] }],
  });
  return result;
}

export async function openWorkpackageDialog(): Promise<string | null> {
  const result = await open({
    multiple: false,
    filters: [
      { name: 'Workpackage files', extensions: ['json'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return result as string | null;
}

export async function createWorkpackage(
  templatePath: string,
  referencePath: string,
  exclusivityPaths: string[],
  useDifferential: boolean,
  params: AnalysisParamsRequest,
  outputFolder: string,
  savePath: string,
): Promise<void> {
  return invoke('create_workpackage', {
    templatePath,
    referencePath,
    exclusivityPaths,
    useDifferential,
    params,
    outputFolder,
    savePath,
  });
}

export async function importWorkpackage(path: string): Promise<WorkpackageImportResult> {
  return invoke('import_workpackage', { path });
}
