"""Scrive licenze/COMPONENTI.txt: i componenti Rust del programma per Windows, con i testi delle loro licenze.
Da rifare quando cambia Cargo.lock: python licenze/crea.py (dopo un cargo fetch). Serve internet per i pochi che non allegano il testo."""
import collections, glob, json, os, subprocess, urllib.request
QUI = os.path.dirname(os.path.abspath(__file__))
PC = "x86_64-pc-windows-msvc"
# Pacchetti che non contengono il file: il testo si legge dal loro progetto.
ALTROVE = {
    "alloc-stdlib": "https://raw.githubusercontent.com/dropbox/rust-alloc-no-stdlib/master/LICENSE",
    "selectors": "https://www.mozilla.org/media/MPL/2.0/index.txt",
    "webview2-com": "https://raw.githubusercontent.com/wravery/webview2-rs/main/LICENSE",
    "webview2-com-macros": "https://raw.githubusercontent.com/wravery/webview2-rs/main/LICENSE",
    "webview2-com-sys": "https://raw.githubusercontent.com/wravery/webview2-rs/main/LICENSE",
    "whatlang": "https://raw.githubusercontent.com/greyblake/whatlang-rs/master/LICENSE",
}
def cargo(*a):
    return subprocess.run(["cargo", *a], cwd=os.path.dirname(QUI), capture_output=True, encoding="utf8", check=True).stdout
pacchetti = json.loads(cargo("metadata", "--format-version", "1", "--locked", "--offline", "--filter-platform", PC))["packages"]
usati = {tuple(r.split()[:2]) for r in cargo("tree", "--locked", "--offline", "--target", PC, "-e", "normal", "--prefix", "none", "--format", "{p}").splitlines() if r.strip()}
testi, elenco = collections.defaultdict(list), []
for p in sorted(pacchetti, key=lambda p: (p["name"], p["version"])):
    if p["name"] == "postilla" or (p["name"], "v" + p["version"]) not in usati: continue
    nome = f'{p["name"]} {p["version"]}'
    elenco.append(f'{nome} | {p["license"]} | {p["repository"] or "https://crates.io/crates/" + p["name"]}')
    file = [f for f in sorted(glob.glob(os.path.join(glob.escape(os.path.dirname(p["manifest_path"])), "*"))) if os.path.isfile(f) and os.path.basename(f).upper().startswith(("LICEN", "COPYING", "NOTICE", "COPYRIGHT", "UNLICENSE"))]
    trovati = [open(f, encoding="utf8", errors="replace").read() for f in file] or [urllib.request.urlopen(ALTROVE[p["name"]], timeout=60).read().decode("utf8")]
    for t in trovati:
        t = "\n".join(r.rstrip() for r in t.replace("\r\n", "\n").replace("\ufeff", "").strip().split("\n"))
        if nome not in testi[t]: testi[t].append(nome)
riga = "=" * 78
with open(os.path.join(QUI, "COMPONENTI.txt"), "w", encoding="utf8", newline="\n") as f:
    f.write("Componenti di altri nel programma Postilla per Windows, con le loro licenze.\nThird-party components in the Postilla program for Windows, with their licences.\n\n")
    f.write("PDF.js, pdf-lib, Bergamot e Archivo hanno la licenza nella propria cartella, in ui/ e web/.\nPDF.js, pdf-lib, Bergamot and Archivo have their licence in their own folder, in ui/ and web/.\n\n")
    f.write("\n".join(elenco) + "\n")
    for t, nomi in testi.items(): f.write(f"\n{riga}\n{', '.join(nomi)}\n{riga}\n\n{t}\n")
print(len(elenco), "componenti,", len(testi), "testi")
