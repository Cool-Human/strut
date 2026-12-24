// Stops an extra console window opening on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let app = tauri::Builder::default()
        // The file system plugin only reaches files chosen in a dialog.
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init());

    #[cfg(target_os = "macos")]
    let app = app.menu(mac::menu).on_menu_event(mac::on_menu_event);

    app.run(tauri::generate_context!())
        .expect("could not start S.T.R.U.T.");
}

/// The standard Mac Quit item ends the app at once, skipping the unsaved work
/// warning. This one closes the window instead, which asks first.
#[cfg(target_os = "macos")]
mod mac {
    use tauri::menu::{Menu, MenuEvent, MenuItem};
    use tauri::{AppHandle, Manager, Wry};

    const QUIT: &str = "quit-after-asking";

    pub fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
        let menu = Menu::default(app)?;
        let items = menu.items()?;
        // Quit is the last item of the first menu.
        if let Some(app_menu) = items.first().and_then(|item| item.as_submenu()) {
            let last = app_menu.items()?.len().saturating_sub(1);
            app_menu.remove_at(last)?;
            let quit = MenuItem::with_id(app, QUIT, "Quit STRUT", true, Some("Cmd+Q"))?;
            app_menu.append(&quit)?;
        }
        Ok(menu)
    }

    pub fn on_menu_event(app: &AppHandle, event: MenuEvent) {
        if event.id() == QUIT {
            for window in app.webview_windows().values() {
                let _ = window.close();
            }
        }
    }
}
