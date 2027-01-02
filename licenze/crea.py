"""Scrive licenze/COMPONENTI.txt: i componenti Rust di Postilla per Windows, Mac, iPhone e iPad, con i testi delle loro licenze.
Da rifare quando cambia Cargo.lock: python licenze/crea.py (dopo un cargo fetch --locked). Serve internet per i pochi che non allegano il testo."""
import collections, glob, json, os, subprocess, urllib.request
QUI = os.path.dirname(os.path.abspath(__file__))
SISTEMI = {"Windows": ["x86_64-pc-windows-msvc"], "Mac": ["aarch64-apple-darwin", "x86_64-apple-darwin"], "iPhone e iPad": ["aarch64-apple-ios"]}
# Pacchetti che non contengono il file: il testo si legge dal loro progetto.
ALTROVE = {
    "alloc-stdlib": "https://raw.githubusercontent.com/dropbox/rust-alloc-no-stdlib/master/LICENSE",
    "selectors": "https://www.mozilla.org/media/MPL/2.0/index.txt",
    "webview2-com": "https://raw.githubusercontent.com/wravery/webview2-rs/main/LICENSE",
    "webview2-com-macros": "https://raw.githubusercontent.com/wravery/webview2-rs/main/LICENSE",
    "webview2-com-sys": "https://raw.githubusercontent.com/wravery/webview2-rs/main/LICENSE",
    "whatlang": "https://raw.githubusercontent.com/greyblake/whatlang-rs/master/LICENSE",
}
# La famiglia objc2 (collegamenti a macOS e iOS) sta in un solo progetto, tutta anche sotto MIT.
OBJC2 = "https://raw.githubusercontent.com/madsmtm/objc2/main/LICENSE-MIT.txt"
def cargo(*a):
    return subprocess.run(["cargo", *a], cwd=os.path.dirname(QUI), capture_output=True, encoding="utf8", check=True).stdout
pacchetti = json.loads(cargo("metadata", "--format-version", "1", "--locked", "--offline"))["packages"]
usati = {s: {tuple(r.split()[:2]) for pc in pcs for r in cargo("tree", "--locked", "--offline", "--target", pc, "-e", "normal", "--prefix", "none", "--format", "{p}").splitlines() if r.strip()} for s, pcs in SISTEMI.items()}
testi, elenco = collections.defaultdict(list), []
for p in sorted(pacchetti, key=lambda p: (p["name"], p["version"])):
    dove = [s for s in SISTEMI if (p["name"], "v" + p["version"]) in usati[s]]
    if p["name"] == "postilla" or not dove: continue
    nome = f'{p["name"]} {p["version"]}'
    elenco.append(f'{nome} | {p["license"]} | {p["repository"] or "https://crates.io/crates/" + p["name"]}' + ("" if len(dove) == len(SISTEMI) else " | solo " + ", ".join(dove)))
    file = [f for f in sorted(glob.glob(os.path.join(glob.escape(os.path.dirname(p["manifest_path"])), "*"))) if os.path.isfile(f) and os.path.basename(f).upper().startswith(("LICEN", "COPYING", "NOTICE", "COPYRIGHT", "UNLICENSE"))]
    trovati = [open(f, encoding="utf8", errors="replace").read() for f in file] or [urllib.request.urlopen(OBJC2 if p["repository"] == "https://github.com/madsmtm/objc2" else ALTROVE[p["name"]], timeout=60).read().decode("utf8")]
    for t in trovati:
        t = "\n".join(r.rstrip() for r in t.replace("\r\n", "\n").replace("\ufeff", "").strip().split("\n"))
        if nome not in testi[t]: testi[t].append(nome)
riga = "=" * 78
with open(os.path.join(QUI, "COMPONENTI.txt"), "w", encoding="utf8", newline="\n") as f:
    f.write("Componenti di altri in Postilla per Windows, Mac, iPhone e iPad, con le loro licenze. «solo» indica dove si trovano, se non sono in tutti.\nThird-party components in Postilla for Windows, Mac, iPhone and iPad, with their licences. «solo» (only) says where they are, if not in all.\n\n")
    f.write("PDF.js, pdf-lib, Bergamot e Archivo hanno la licenza nella propria cartella, in ui/ e web/.\nPDF.js, pdf-lib, Bergamot and Archivo have their licence in their own folder, in ui/ and web/.\n\n")
    f.write("\n".join(elenco) + "\n")
    for t, nomi in testi.items(): f.write(f"\n{riga}\n{', '.join(nomi)}\n{riga}\n\n{t}\n")
print({s: len(u) - 1 for s, u in usati.items()}, len(elenco), "componenti,", len(testi), "testi")
