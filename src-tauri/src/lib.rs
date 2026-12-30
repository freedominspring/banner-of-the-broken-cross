#[tauri::command]
fn game_fullscreen(window: tauri::Window) -> Result<bool, String> {
  window.is_fullscreen().map_err(|error| error.to_string())
}

#[tauri::command]
fn open_credit_link(link: String) -> Result<(), String> {
  let url = match link.as_str() {
    "book" => "https://www.amazon.com/dp/1951298144",
    "publisher" => "https://melodiumhouse.com/",
    _ => return Err("Unknown credits link".into()),
  };
  #[cfg(target_os="windows")]
  let launched = std::process::Command::new("rundll32.exe").args(["url.dll,FileProtocolHandler", url]).spawn();
  #[cfg(target_os="macos")]
  let launched = std::process::Command::new("open").arg(url).spawn();
  #[cfg(all(not(target_os="windows"), not(target_os="macos")))]
  let launched = std::process::Command::new("xdg-open").arg(url).spawn();
  launched.map(|_| ()).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_game_fullscreen(window: tauri::Window, fullscreen: bool) -> Result<bool, String> {
  window.set_fullscreen(fullscreen).map_err(|error| error.to_string())?;
  window.is_fullscreen().map_err(|error| error.to_string())
}

#[tauri::command]
fn set_game_window_size(window: tauri::Window, size: String) -> Result<serde_json::Value, String> {
  if window.is_fullscreen().map_err(|e|e.to_string())? { return Err("Choose Windowed first".into()); }
  if !["1024x600","1280x720","1600x900","1920x1080","2560x1440"].contains(&size.as_str()) { return Err("Unsupported window size".into()); }
  let values: Vec<f64> = size.split('x').filter_map(|s|s.parse().ok()).collect();
  window.unmaximize().map_err(|e|e.to_string())?;
  window.set_size(tauri::LogicalSize::new(values[0],values[1])).map_err(|e|e.to_string())?;
  Ok(serde_json::json!({"mode":"windowed","native":true,"exclusiveSupported":false,"width":values[0],"height":values[1]}))
}

/// Stable installer/shortcut entrypoint. The native child owns the graphics swapchain.
/// Development without a packaged runtime keeps the legacy WebView2 frontend.
#[cfg(target_os="windows")]
fn run_native_desktop() -> bool {
  let Ok(exe)=std::env::current_exe() else { return false; };
  let Some(parent)=exe.parent() else { return false; };
  let runtime=parent.join("native-runtime").join("broken-cross-native.exe");
  if !runtime.is_file() { return false; }
  match std::process::Command::new(&runtime).current_dir(runtime.parent().unwrap()).spawn() {
    Ok(mut child) => { let _=child.wait(); true },
    Err(_) => false,
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  #[cfg(target_os="windows")]
  if run_native_desktop() { return; }
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![game_fullscreen, set_game_fullscreen, set_game_window_size, open_credit_link])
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
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
