//! Minimal Tauri shell. The local backend sidecar is not wired yet; see
//! src-tauri/README.md for the documented architectural gap.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running OSINTDawn");
}
