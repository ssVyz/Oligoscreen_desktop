// Input Data tab
import { state, updateState } from '../../state.ts';
import {
  openFastaDialog,
  openFolderDialog,
  openWorkpackageDialog,
  saveWorkpackageDialog,
  createWorkpackage,
  importWorkpackage,
  parseTemplateFile,
  parseReferenceFile,
  parseExclusivityFile,
} from '../../api.ts';
import type { ExclusivityFileEntry, WorklistJob, WorkpackageImportResult } from '../../types.ts';

export function renderInputTab(container: HTMLElement): void {
  container.innerHTML = `
    <div class="tab-content input-tab">
      <section class="input-section">
        <h3>Template Sequence</h3>
        <div class="input-row">
          <button id="load-template-btn" class="btn">Load Template</button>
          <button id="clear-template-btn" class="btn btn-secondary" ${!state.templatePath ? 'disabled' : ''}>Clear</button>
        </div>
        <div class="file-info" id="template-info">
          ${state.templateFileName
            ? `<span class="file-name">${state.templateFileName}</span>
               <span class="file-detail">${state.templateName} &mdash; ${state.templateLength} bp</span>`
            : '<span class="file-placeholder">No template loaded</span>'}
        </div>
        ${state.templateError ? `<div class="error-msg">${state.templateError}</div>` : ''}
      </section>

      <section class="input-section">
        <h3>Reference Sequences</h3>
        <div class="input-row">
          <button id="load-reference-btn" class="btn">Load References</button>
          <button id="clear-reference-btn" class="btn btn-secondary" ${!state.referencePath ? 'disabled' : ''}>Clear</button>
        </div>
        <div class="file-info" id="reference-info">
          ${state.referenceFileName
            ? `<span class="file-name">${state.referenceFileName}</span>
               <span class="file-detail">${state.referenceCount} sequences (${state.referenceMinLength}&ndash;${state.referenceMaxLength} bp)</span>`
            : '<span class="file-placeholder">No references loaded</span>'}
        </div>
        ${state.referenceError ? `<div class="error-msg">${state.referenceError}</div>` : ''}
      </section>

      <section class="input-section">
        <h3>Differential Analysis</h3>
        <div class="input-row">
          <label class="checkbox-label">
            <input type="checkbox" id="use-differential" ${state.useDifferential ? 'checked' : ''} />
            Enable exclusivity/differential analysis
          </label>
        </div>
        <div id="exclusivity-section" class="${state.useDifferential ? '' : 'hidden'}">
          <div class="input-row">
            <button id="add-exclusivity-btn" class="btn">Add Exclusivity File</button>
          </div>
          <div id="exclusivity-file-list">
            ${state.exclusivityFiles.length === 0
              ? '<div class="file-placeholder">No exclusivity files loaded</div>'
              : state.exclusivityFiles.map((f, i) => `
                  <div class="exclusivity-file-entry">
                    <span class="file-name">${f.fileName}</span>
                    <span class="file-detail">${f.sequenceCount} seqs (${f.minLength}&ndash;${f.maxLength} bp)</span>
                    <button class="btn btn-small btn-danger remove-excl-btn" data-index="${i}">Remove</button>
                  </div>
                `).join('')}
          </div>
          ${state.exclusivityError ? `<div class="error-msg">${state.exclusivityError}</div>` : ''}
        </div>
      </section>

      <section class="input-section">
        <h3>Output Folder (optional)</h3>
        <div class="input-row">
          <button id="select-output-folder-btn" class="btn btn-secondary">Select Folder</button>
          ${state.outputFolder
            ? `<span class="file-name">${state.outputFolder}</span>
               <button id="clear-output-folder-btn" class="btn btn-small btn-secondary">Clear</button>`
            : '<span class="file-placeholder">Auto-save disabled</span>'}
        </div>
      </section>

      <div class="input-actions">
        <button id="add-wp-to-worklist-btn" class="btn btn-secondary">
          Add Workpackage to Worklist
        </button>
        <button id="create-wp-btn" class="btn btn-secondary"
          ${!state.templatePath || !state.referencePath ? 'disabled' : ''}>
          Create Workpackage
        </button>
        <button id="add-to-worklist-btn" class="btn btn-primary"
          ${!state.templatePath || !state.referencePath ? 'disabled' : ''}>
          Add to Worklist
        </button>
      </div>
    </div>
  `;

  bindInputEvents(container);
}

function bindInputEvents(container: HTMLElement): void {
  container.querySelector('#load-template-btn')?.addEventListener('click', async () => {
    const path = await openFastaDialog();
    if (!path) return;
    try {
      const info = await parseTemplateFile(path);
      updateState({
        templatePath: path,
        templateFileName: info.file_name,
        templateName: info.name,
        templateLength: info.sequence_length,
        templateError: null,
      });
    } catch (e) {
      updateState({ templateError: String(e), templatePath: null, templateFileName: null, templateName: null, templateLength: null });
    }
  });

  container.querySelector('#clear-template-btn')?.addEventListener('click', () => {
    updateState({ templatePath: null, templateFileName: null, templateName: null, templateLength: null, templateError: null });
  });

  container.querySelector('#load-reference-btn')?.addEventListener('click', async () => {
    const path = await openFastaDialog();
    if (!path) return;
    try {
      const info = await parseReferenceFile(path);
      updateState({
        referencePath: path,
        referenceFileName: info.file_name,
        referenceCount: info.sequence_count,
        referenceMinLength: info.min_length,
        referenceMaxLength: info.max_length,
        referenceError: null,
      });
    } catch (e) {
      updateState({ referenceError: String(e), referencePath: null, referenceFileName: null, referenceCount: null, referenceMinLength: null, referenceMaxLength: null });
    }
  });

  container.querySelector('#clear-reference-btn')?.addEventListener('click', () => {
    updateState({ referencePath: null, referenceFileName: null, referenceCount: null, referenceMinLength: null, referenceMaxLength: null, referenceError: null });
  });

  container.querySelector('#use-differential')?.addEventListener('change', (e) => {
    updateState({ useDifferential: (e.target as HTMLInputElement).checked });
  });

  container.querySelector('#add-exclusivity-btn')?.addEventListener('click', async () => {
    const path = await openFastaDialog();
    if (!path) return;
    try {
      const info = await parseExclusivityFile(path);
      const entry: ExclusivityFileEntry = {
        path,
        fileName: info.file_name,
        sequenceCount: info.sequence_count,
        minLength: info.min_length,
        maxLength: info.max_length,
      };
      updateState({
        exclusivityFiles: [...state.exclusivityFiles, entry],
        exclusivityError: null,
      });
    } catch (e) {
      updateState({ exclusivityError: String(e) });
    }
  });

  container.querySelectorAll('.remove-excl-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt((btn as HTMLElement).dataset.index ?? '0', 10);
      const files = [...state.exclusivityFiles];
      files.splice(idx, 1);
      updateState({ exclusivityFiles: files });
    });
  });

  container.querySelector('#select-output-folder-btn')?.addEventListener('click', async () => {
    const path = await openFolderDialog();
    if (path) updateState({ outputFolder: path });
  });

  container.querySelector('#clear-output-folder-btn')?.addEventListener('click', () => {
    updateState({ outputFolder: null });
  });

  container.querySelector('#create-wp-btn')?.addEventListener('click', async () => {
    if (!state.templatePath || !state.referencePath) return;
    await handleCreateWorkpackage();
  });

  container.querySelector('#add-wp-to-worklist-btn')?.addEventListener('click', async () => {
    await handleImportWorkpackage();
  });

  container.querySelector('#add-to-worklist-btn')?.addEventListener('click', () => {
    if (!state.templatePath || !state.referencePath) return;
    addToWorklist();
  });
}

import { buildParamsRequest } from '../../state.ts';

async function handleCreateWorkpackage(): Promise<void> {
  // Ensure output folder is set — prompt if not
  let outputFolder = state.outputFolder;
  if (!outputFolder) {
    outputFolder = await openFolderDialog();
    if (!outputFolder) return;
    updateState({ outputFolder });
  }

  // Open save dialog for the workpackage file
  const baseName = state.templateFileName?.replace(/\.[^.]+$/, '') ?? 'workpackage';
  const savePath = await saveWorkpackageDialog(`${baseName}_wp.json`);
  if (!savePath) return;

  try {
    updateState({ statusMessage: 'Creating workpackage...' });
    await createWorkpackage(
      state.templatePath!,
      state.referencePath!,
      state.exclusivityFiles.map((f) => f.path),
      state.useDifferential,
      buildParamsRequest(),
      outputFolder,
      savePath,
    );
    updateState({ statusMessage: `Workpackage saved to ${savePath}` });
  } catch (e) {
    updateState({ statusMessage: `Failed to create workpackage: ${e}` });
  }
}

async function handleImportWorkpackage(): Promise<void> {
  const path = await openWorkpackageDialog();
  if (!path) return;

  try {
    updateState({ statusMessage: 'Importing workpackage...' });
    const result: WorkpackageImportResult = await importWorkpackage(path);

    const job: WorklistJob = {
      id: state.nextJobId,
      templateFileName: result.template_file_name,
      templatePath: result.template_path,
      referenceFileName: result.reference_file_name,
      referencePath: result.reference_path,
      useDifferential: result.use_differential,
      exclusivityPaths: result.exclusivity_paths,
      exclusivityFileNames: result.exclusivity_file_names,
      templateLength: result.template_length,
      referenceCount: result.reference_count,
      exclusivityCount: result.exclusivity_count,
      params: result.params,
      outputFolder: result.output_folder,
    };

    updateState({
      worklist: [...state.worklist, job],
      nextJobId: state.nextJobId + 1,
      statusMessage: `Workpackage imported as Job #${state.nextJobId}`,
    });
  } catch (e) {
    updateState({ statusMessage: `Failed to import workpackage: ${e}` });
  }
}

function addToWorklist(): void {
  const job: WorklistJob = {
    id: state.nextJobId,
    templateFileName: state.templateFileName ?? '',
    templatePath: state.templatePath!,
    referenceFileName: state.referenceFileName ?? '',
    referencePath: state.referencePath!,
    useDifferential: state.useDifferential,
    exclusivityPaths: state.exclusivityFiles.map((f) => f.path),
    exclusivityFileNames: state.exclusivityFiles.map((f) => f.fileName),
    templateLength: state.templateLength ?? 0,
    referenceCount: state.referenceCount ?? 0,
    exclusivityCount: state.exclusivityFiles.reduce((sum, f) => sum + f.sequenceCount, 0),
    params: buildParamsRequest(),
    outputFolder: state.outputFolder,
  };

  updateState({
    worklist: [...state.worklist, job],
    nextJobId: state.nextJobId + 1,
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
    exclusivityFiles: [],
    exclusivityError: null,
    useDifferential: false,
    statusMessage: `Job #${state.nextJobId} added to worklist`,
  });
}
