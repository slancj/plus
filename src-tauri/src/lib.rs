use rfd::FileDialog;

#[tauri::command]
fn open_file() -> Option<(String, String)> {
    let path = FileDialog::new().pick_file()?;
    let contents = std::fs::read_to_string(&path).ok()?;
    Some((path.display().to_string(), contents))
}

#[tauri::command]
fn save_file(contents: String) -> Option<String> {
    let path = FileDialog::new()
        .set_title("Save File")
        .add_filter("Text", &["txt"])
        .save_file()?;
    std::fs::write(&path, contents).ok()?;
    Some(path.display().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![open_file, save_file])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
