use mimalloc::MiMalloc;

#[global_allocator]
static GLOBAL: MiMalloc = MiMalloc;

mod analysis;
mod commands;

use commands::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::parse_template_file,
            commands::parse_reference_file,
            commands::parse_exclusivity_file,
            commands::start_analysis,
            commands::save_results,
            commands::load_results,
            commands::get_system_thread_count,
            commands::create_workpackage,
            commands::import_workpackage,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
