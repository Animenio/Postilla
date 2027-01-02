// Su che cosa gira Postilla. WEB: browser, iPhone e iPad. APPLE: tastiera con ⌘. MAC: l'app per Mac.
export const WEB = !!window.__TAURI__.web;
export const APPLE = /^(?:Mac|iP)/.test(navigator.platform);
export const MAC = APPLE && !WEB;
/** Ctrl+Canc; sul Mac ⇧⌘⌫, perché ⌘⌫ in un testo cancella la riga. */
export const tastoElimina = e => APPLE ? e.metaKey && e.shiftKey && e.key === "Backspace" : e.ctrlKey && e.key === "Delete";
/** Il tasto dei comandi. Sul Mac Ctrl serve ad altro: nel testo sposta il cursore, con il mouse è il tasto destro. */
export const comando = e => APPLE ? e.metaKey : e.ctrlKey || e.metaKey;
