// Minimal Tauri 2 host for the badgerDS F0 WebView2 smoke.
//
// It opens ONE window on a variant page embedded at build time (frontend/<variant>/index.html) and does
// nothing else: no plugins, no commands, no capability file (the ACL denies every core command), no
// remote URL (the CSP allows only 'self'). The checks are driven from outside through the WebView2
// DevTools protocol (spike/tauri-smoke/run.mjs; the optional second argument is for a person), which is only reachable on loopback while the smoke runs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{WebviewUrl, WebviewWindowBuilder};

const VARIANTS: [&str; 4] = ["a-react", "a-angular", "b-react", "b-angular"];
const FIXTURES: [&str; 3] = ["dialog", "form", "tooltip"];

fn main() {
    let mut args = std::env::args().skip(1);
    let variant = args.next().unwrap_or_default();
    // Optional fixture for a person driving the window by hand (NVDA pass); the automated smoke passes none.
    let fixture = args.next();
    if !VARIANTS.contains(&variant.as_str()) || fixture.as_deref().is_some_and(|f| !FIXTURES.contains(&f)) {
        eprintln!("usage: badgerds-tauri-smoke <{}> [{}]", VARIANTS.join("|"), FIXTURES.join("|"));
        std::process::exit(2);
    }
    let page = match &fixture {
        Some(f) => format!("{variant}/index.html?fixture={f}"),
        None => format!("{variant}/index.html"),
    };
    tauri::Builder::default()
        .setup(move |app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App(page.clone().into()))
                .title(format!("badgerDS smoke {variant}"))
                .inner_size(480.0, 320.0)
                .resizable(false)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running the smoke host");
}
