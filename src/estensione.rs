//! Il solo collegamento con l'AI, senza finestra né WebView: è il programma dentro l'estensione per Claude Desktop (ai/).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![allow(dead_code)] // dei moduli condivisi con l'app qui serve solo una parte

mod accesso;
mod ai;
mod appstate;
mod proposte;
mod store;
mod text;

fn main() { ai::servi() }
