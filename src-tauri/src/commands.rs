//! Tauri command handlers for the Oligoscreen app

use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{Emitter, State};

use crate::analysis::{
    parse_reference_fasta, parse_template_fasta, run_screening, AnalysisMethod, AnalysisParams,
    PairwiseParams, ProgressUpdate, ReferenceData, ScreeningResults, ThreadCount,
};

/// Serializable progress event sent to the frontend
#[derive(Debug, Clone, Serialize)]
pub struct ProgressEvent {
    pub current_length: u32,
    pub current_position: usize,
    pub total_positions: usize,
    pub lengths_completed: u32,
    pub total_lengths: u32,
    pub message: String,
}

impl From<ProgressUpdate> for ProgressEvent {
    fn from(p: ProgressUpdate) -> Self {
        Self {
            current_length: p.current_length,
            current_position: p.current_position,
            total_positions: p.total_positions,
            lengths_completed: p.lengths_completed,
            total_lengths: p.total_lengths,
            message: p.message,
        }
    }
}

/// Info returned after parsing a template file
#[derive(Debug, Clone, Serialize)]
pub struct TemplateInfo {
    pub name: String,
    pub sequence_length: usize,
    pub file_name: String,
}

/// Info returned after parsing a reference file
#[derive(Debug, Clone, Serialize)]
pub struct ReferenceInfo {
    pub sequence_count: usize,
    pub min_length: usize,
    pub max_length: usize,
    pub file_name: String,
}

/// Info returned after parsing an exclusivity file
#[derive(Debug, Clone, Serialize)]
pub struct ExclusivityInfo {
    pub sequence_count: usize,
    pub min_length: usize,
    pub max_length: usize,
    pub file_name: String,
}

/// Analysis request from the frontend
#[derive(Debug, Clone, Deserialize)]
pub struct AnalysisRequest {
    pub template_path: String,
    pub reference_path: String,
    pub exclusivity_paths: Vec<String>,
    pub use_differential: bool,
    pub params: AnalysisParamsRequest,
}

/// Analysis parameters from the frontend
#[derive(Debug, Clone, Deserialize)]
pub struct AnalysisParamsRequest {
    pub method: String,
    pub fixed_ambiguities: Option<u32>,
    pub incremental_pct: Option<u32>,
    pub incremental_max_amb: Option<u32>,
    pub match_score: i32,
    pub mismatch_score: i32,
    pub gap_open_penalty: i32,
    pub gap_extend_penalty: i32,
    pub max_mismatches: u32,
    pub exclude_n: bool,
    pub min_oligo_length: u32,
    pub max_oligo_length: u32,
    pub resolution: u32,
    pub coverage_threshold: f64,
    pub thread_count: String,
    pub manual_threads: Option<usize>,
}

/// App state for managing analysis
#[allow(dead_code)]
pub struct AppState {
    pub cancel_flag: Mutex<bool>,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            cancel_flag: Mutex::new(false),
        }
    }
}

#[tauri::command]
pub fn parse_template_file(path: String) -> Result<TemplateInfo, String> {
    let content = std::fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {}", e))?;
    let template = parse_template_fasta(&content)?;
    let file_name = std::path::Path::new(&path)
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_default();

    Ok(TemplateInfo {
        name: template.name,
        sequence_length: template.sequence.len(),
        file_name,
    })
}

#[tauri::command]
pub fn parse_reference_file(path: String) -> Result<ReferenceInfo, String> {
    let content = std::fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {}", e))?;
    let refs = parse_reference_fasta(&content)?;
    let file_name = std::path::Path::new(&path)
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_default();

    let min_length = refs.sequences.iter().map(|s| s.len()).min().unwrap_or(0);
    let max_length = refs.sequences.iter().map(|s| s.len()).max().unwrap_or(0);

    Ok(ReferenceInfo {
        sequence_count: refs.len(),
        min_length,
        max_length,
        file_name,
    })
}

#[tauri::command]
pub fn parse_exclusivity_file(path: String) -> Result<ExclusivityInfo, String> {
    let content = std::fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {}", e))?;
    let refs = parse_reference_fasta(&content)?;
    let file_name = std::path::Path::new(&path)
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_default();

    let min_length = refs.sequences.iter().map(|s| s.len()).min().unwrap_or(0);
    let max_length = refs.sequences.iter().map(|s| s.len()).max().unwrap_or(0);

    Ok(ExclusivityInfo {
        sequence_count: refs.len(),
        min_length,
        max_length,
        file_name,
    })
}

#[tauri::command]
pub async fn start_analysis(
    app: tauri::AppHandle,
    request: AnalysisRequest,
    _state: State<'_, AppState>,
) -> Result<ScreeningResults, String> {
    // Parse files
    let template_content =
        std::fs::read_to_string(&request.template_path).map_err(|e| format!("Failed to read template: {}", e))?;
    let template = parse_template_fasta(&template_content)?;

    let reference_content =
        std::fs::read_to_string(&request.reference_path).map_err(|e| format!("Failed to read references: {}", e))?;
    let references = parse_reference_fasta(&reference_content)?;

    // Parse exclusivity files if differential mode
    let exclusivity = if request.use_differential && !request.exclusivity_paths.is_empty() {
        let mut combined = ReferenceData::new();
        for path in &request.exclusivity_paths {
            let content =
                std::fs::read_to_string(path).map_err(|e| format!("Failed to read exclusivity file: {}", e))?;
            let data = parse_reference_fasta(&content)?;
            combined.sequences.extend(data.sequences);
            combined.names.extend(data.names);
        }
        Some(combined)
    } else {
        None
    };

    // Build AnalysisParams
    let method = match request.params.method.as_str() {
        "fixed" => AnalysisMethod::FixedAmbiguities(request.params.fixed_ambiguities.unwrap_or(1)),
        "incremental" => AnalysisMethod::Incremental(
            request.params.incremental_pct.unwrap_or(50),
            request.params.incremental_max_amb,
        ),
        _ => AnalysisMethod::NoAmbiguities,
    };

    let thread_count = match request.params.thread_count.as_str() {
        "manual" => ThreadCount::Fixed(request.params.manual_threads.unwrap_or(1)),
        _ => ThreadCount::Auto,
    };

    let params = AnalysisParams {
        method,
        pairwise: PairwiseParams {
            match_score: request.params.match_score,
            mismatch_score: request.params.mismatch_score,
            gap_open_penalty: request.params.gap_open_penalty,
            gap_extend_penalty: request.params.gap_extend_penalty,
            max_mismatches: request.params.max_mismatches,
        },
        exclude_n: request.params.exclude_n,
        min_oligo_length: request.params.min_oligo_length,
        max_oligo_length: request.params.max_oligo_length,
        resolution: request.params.resolution,
        coverage_threshold: request.params.coverage_threshold,
        thread_count,
    };

    // Run analysis on a blocking thread with progress events
    let app_handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let (progress_tx, progress_rx) = std::sync::mpsc::channel::<ProgressUpdate>();

        // Spawn a thread to forward progress events to the frontend
        let app_for_progress = app_handle.clone();
        std::thread::spawn(move || {
            while let Ok(progress) = progress_rx.recv() {
                let event: ProgressEvent = progress.into();
                let _ = app_for_progress.emit("analysis-progress", &event);
            }
        });

        run_screening(
            &template,
            &references,
            &params,
            exclusivity.as_ref(),
            Some(progress_tx),
        )
    })
    .await
    .map_err(|e| format!("Analysis thread failed: {}", e))?;

    Ok(result)
}

#[tauri::command]
pub fn save_results(path: String, results: ScreeningResults) -> Result<(), String> {
    let json =
        serde_json::to_string_pretty(&results).map_err(|e| format!("Failed to serialize results: {}", e))?;
    std::fs::write(&path, json).map_err(|e| format!("Failed to write file: {}", e))?;
    Ok(())
}

#[tauri::command]
pub fn load_results(path: String) -> Result<ScreeningResults, String> {
    let content = std::fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {}", e))?;
    let results: ScreeningResults =
        serde_json::from_str(&content).map_err(|e| format!("Failed to parse results: {}", e))?;
    Ok(results)
}

#[tauri::command]
pub fn get_system_thread_count() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1)
}
