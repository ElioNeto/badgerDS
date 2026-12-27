// Minimal Tauri 2 host for the badgerDS F0 WebView2 smoke.
//
// It opens ONE window on a variant page embedded at build time (frontend/<variant>/index.html) and does
// nothing else: no plugins, no commands, no capability file (the ACL denies every core command), no
// remote URL (the CSP allows only 'self'). The checks are driven from outside through the WebView2
// DevTools protocol (spike/tauri-smoke/run.mjs), which is only reachable on loopback while the smoke runs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{WebviewUrl, WebviewWindowBuilder};

const VARIANTS: [&str; 4] = ["a-react", "a-angular", "b-react", "b-angular"];

fn main() {
    let variant = std::env::args().nth(1).unwrap_or_default();
    if !VARIANTS.contains(&variant.as_str()) {
        eprintln!("usage: badgerds-tauri-smoke <{}>", VARIANTS.join("|"));
        std::process::exit(2);
    }
    tauri::Builder::default()
        .setup(move |app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App(format!("{variant}/index.html").into()))
                .title(format!("badgerDS smoke {variant}"))
                .inner_size(480.0, 320.0)
                .resizable(false)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running the smoke host");
}
