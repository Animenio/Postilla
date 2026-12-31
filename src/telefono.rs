//! Postilla per iPhone e iPad: la stessa interfaccia della versione web (`web/dist`) dentro l'app, senza rete.
//! Documenti, note ed evidenze stanno nell'archivio dell'app (`web/piattaforma.js`). Su Windows e Mac si parte da `main.rs`.
#![cfg(mobile)]

#[tauri::mobile_entry_point]
pub fn avvia() {
    tauri::Builder::default()
        .setup(|app| { tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default()).build()?; Ok(()) })
        .run(tauri::generate_context!())
        .expect("avvio di Postilla non riuscito");
}
