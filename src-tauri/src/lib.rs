use rfd::FileDialog;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const TEXT_FILTERS: &[(&str, &[&str])] = &[("Text", &["txt", "md"]), ("All Files", &["*"])];

fn with_filters(mut dialog: FileDialog) -> FileDialog {
    for (name, exts) in TEXT_FILTERS.iter() {
        dialog = dialog.add_filter(*name, *exts);
    }
    dialog
}

fn mtime_epoch(path: &Path) -> Option<u64> {
    fs::metadata(path)
        .ok()?
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|d| d.as_secs())
}

fn atomic_write(path: &Path, contents: &str) -> io::Result<()> {
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "invalid file name"))?;
    let dir = path
        .parent()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "invalid path"))?;
    let tmp_path: PathBuf = dir.join(format!(".{file_name}.tmp"));

    {
        let mut tmp = File::create(&tmp_path)?;
        tmp.write_all(contents.as_bytes())?;
        tmp.sync_all()?;
    }

    match fs::rename(&tmp_path, path) {
        Ok(()) => Ok(()),
        Err(e) => {
            let _ = fs::remove_file(&tmp_path);
            Err(e)
        }
    }
}

#[tauri::command]
fn pick_open_path() -> Option<String> {
    with_filters(FileDialog::new())
        .pick_file()
        .map(|p| p.display().to_string())
}

#[tauri::command]
fn pick_save_path() -> Option<String> {
    with_filters(FileDialog::new())
        .save_file()
        .map(|p| p.display().to_string())
}

#[derive(serde::Serialize)]
struct LoadedFile {
    contents: String,
    mtime: u64,
}

#[tauri::command]
fn read_file(path: String) -> Result<LoadedFile, String> {
    let contents = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let mtime = mtime_epoch(Path::new(&path)).unwrap_or(0);
    Ok(LoadedFile { contents, mtime })
}

#[tauri::command]
fn write_file(path: String, contents: String) -> Result<u64, String> {
    let path_buf = PathBuf::from(&path);
    atomic_write(&path_buf, &contents).map_err(|e| e.to_string())?;
    Ok(mtime_epoch(&path_buf).unwrap_or(0))
}

#[tauri::command]
fn stat_file(path: String) -> Option<u64> {
    mtime_epoch(Path::new(&path))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            pick_open_path,
            pick_save_path,
            read_file,
            write_file,
            stat_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
