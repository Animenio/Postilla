"""Crea «Prova Word.applescript»: un solo file, da aprire sul Mac con Editor Script, per vedere se Word per Mac converte in PDF
quando glielo chiede un altro programma. Contiene prova.sh, prova.js e un documento Word di prova. python mac/prova-word/crea.py"""
import base64, io, os, zipfile
QUI = os.path.dirname(os.path.abspath(__file__))
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
TESTO = ("Questo paragrafo serve a confrontare come Word divide righe e pagine su Windows e sul Mac. Se ogni riga comincia e finisce con le stesse "
         "parole, i riferimenti a pagina e riga restano validi da un computer all'altro. Le lettere accentate sono \u00e0, \u00e8, \u00ec, \u00f2 e \u00f9.")

def par(t, stile="", dentro=""):
    s = f'<w:pPr><w:pStyle w:val="{stile}"/></w:pPr>' if stile else ""
    return f'<w:p>{s}{dentro}<w:r><w:t xml:space="preserve">{t}</w:t></w:r></w:p>'

def commentato(n, t):
    return (f'<w:p><w:commentRangeStart w:id="{n}"/><w:r><w:t>{t}</w:t></w:r><w:commentRangeEnd w:id="{n}"/>'
            f'<w:r><w:commentReference w:id="{n}"/></w:r></w:p>')

def documento():
    corpo = [par("Documento di prova di Postilla", "Titolo")]
    for s in range(1, 5):
        corpo.append(par(f"Sezione {s}", "Sezione"))
        corpo += [par(f"{s}.{p} {TESTO}") for p in range(1, 7)]
        if s < 3: corpo.append(commentato(s - 1, f"Frase con il commento numero {s}."))
        if s == 2:
            riga = lambda *c: "<w:tr>" + "".join(f'<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>{par(x)}</w:tc>' for x in c) + "</w:tr>"
            bordi = "".join(f'<w:{b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>' for b in ("top", "left", "bottom", "right", "insideH", "insideV"))
            corpo.append(f'<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>{bordi}</w:tblBorders></w:tblPr><w:tblGrid>' + '<w:gridCol w:w="3000"/>' * 3
                         + "</w:tblGrid>" + riga("Anno", "Casi", "Media") + riga("2025", "120", "3,4") + riga("2026", "135", "3,9") + "</w:tbl>" + par(""))
    pagina = ('<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/>'
              '<w:pgMar w:top="1417" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>')
    tipo = "application/vnd.openxmlformats-officedocument.wordprocessingml."
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"
    stile = lambda i, n, pt, extra: f'<w:style w:type="paragraph" w:styleId="{i}"><w:name w:val="{n}"/><w:pPr>{extra}</w:pPr><w:rPr><w:b/><w:sz w:val="{pt * 2}"/></w:rPr></w:style>'
    testa = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    pezzi = {
        "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
            + "".join(f'<Override PartName="/word/{f}.xml" ContentType="{tipo}{t}+xml"/>' for f, t in (("document", "document.main"), ("styles", "styles"), ("comments", "comments"), ("footer1", "footer"))) + "</Types>",
        "_rels/.rels": f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{rel}officeDocument" Target="word/document.xml"/></Relationships>',
        "word/_rels/document.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + "".join(f'<Relationship Id="rId{i}" Type="{rel}{t}" Target="{f}.xml"/>' for i, t, f in ((1, "styles", "styles"), (2, "comments", "comments"), (3, "footer", "footer1"))) + "</Relationships>",
        "word/document.xml": f'<w:document {W}><w:body>{"".join(corpo)}{pagina}</w:body></w:document>',
        "word/styles.xml": f'<w:styles {W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="it-IT"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normale"><w:name w:val="Normal"/></w:style>'
            + stile("Titolo", "Title", 20, '<w:spacing w:after="240"/>') + stile("Sezione", "heading 1", 14, '<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/>') + "</w:styles>",
        "word/comments.xml": f'<w:comments {W}>' + "".join(f'<w:comment w:id="{n}" w:author="Prova" w:initials="P" w:date="2027-01-01T10:00:00Z">{par(f"Commento di prova numero {n + 1}")}</w:comment>' for n in (0, 1)) + "</w:comments>",
        "word/footer1.xml": f'<w:ftr {W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>',
    }
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        for n, t in pezzi.items():
            z.writestr(zipfile.ZipInfo(n, (2027, 1, 1, 0, 0, 0)), testa + t, zipfile.ZIP_DEFLATED)
    return b.getvalue()

def letterale(t): return '"' + t.replace("\\", "\\\\").replace('"', '\\"') + '"'
def leggi(n): return open(os.path.join(QUI, n), encoding="utf8").read().replace("\r\n", "\n")

MODELLO = '''-- PROVA DI WORD PER POSTILLA
-- Premi il pulsante con il triangolo, in alto, e segui le finestre. Dura circa tre minuti.
-- Chiede a Word di aprire un documento di prova e di salvarlo come PDF, cinque volte.
-- Non legge i tuoi documenti e non invia nulla: alla fine trovi un file .zip da rimandare a chi ti ha chiesto la prova.

property titolo : "Prova di Word per Postilla"
property cartella : ""

-- I comandi della prova
property testoShell : @SH@

-- Che cosa si chiede a Word
property testoWord : @JS@

-- Il documento Word di prova
property documento : @DOC@

on esegui(argomenti)
	return do shell script "/bin/bash " & quoted form of (cartella & "/prova.sh") & " " & argomenti
end esegui

on scriviFile(nome, testo)
	do shell script "printf '%s' " & quoted form of testo & " | tr '\\\\r' '\\\\n' > " & quoted form of (cartella & "/" & nome)
end scriviFile

on chiedi(frase)
	activate
	set risposta to button returned of (display dialog frase & return & return & "Quante richieste di permesso sono comparse adesso?" buttons {"Nessuna", "Una", "Diverse"} default button 1 with title titolo)
	esegui("nota " & quoted form of ("richieste viste: " & risposta))
end chiedi

on prova(numero, luogo)
	set esito to esegui("converti " & numero & " " & luogo)
	if esito is "ok" then
		set frase to "Prova " & numero & " di 5: riuscita."
	else
		set frase to "Prova " & numero & " di 5: non riuscita. Va bene lo stesso, serve saperlo."
	end if
	chiedi(frase)
end prova

on run
	display dialog "Questa prova controlla se Word sul Mac sa trasformare un documento in PDF quando glielo chiede un altro programma." & return & return & "Usa solo un documento di prova. Non legge i tuoi documenti e non invia nulla." & return & return & "Se compare una richiesta di permesso, accettala e tieni il conto: dopo ogni prova ti chiedo quante ne hai viste." & return & return & "Se per un minuto non succede nulla, fai clic sull'icona di Word nel Dock: la richiesta potrebbe essere nascosta." buttons {"Annulla", "Comincia"} default button 2 cancel button 1 with title titolo
	set cartella to do shell script "d=\\"$HOME/Prova Postilla $(date +%H%M%S)\\"; mkdir \\"$d\\" && printf '%s' \\"$d\\""
	scriviFile("prova.sh", testoShell)
	scriviFile("prova.js", testoWord)
	do shell script "printf '%s' " & quoted form of documento & " | /usr/bin/base64 -D > " & quoted form of (cartella & "/prova.docx")
	if esegui("info") is "manca" then
		display dialog "Su questo Mac non trovo Microsoft Word, quindi la prova non si fa." buttons {"OK"} default button 1 with title titolo
		return
	end if
	repeat while esegui("aperto") is "si"
		display dialog "Word deve essere chiuso. Salva i tuoi documenti, esci da Word e poi premi Continua." buttons {"Annulla", "Continua"} default button 2 cancel button 1 with title titolo
	end repeat
	try
		prova(1, "tmp")
		prova(2, "tmp")
		prova(3, "word")
		prova(4, "word")
		esegui("apri")
		chiedi("Ho aperto in Word un secondo documento di prova.")
		prova(5, "word")
	on error messaggio number codice
		esegui("nota " & quoted form of ("prova interrotta: " & codice & " " & messaggio))
	end try
	esegui("chiudi")
	activate
	set commento to text returned of (display dialog "Ultima domanda: che cosa chiedevano le finestre? Scrivi anche se Word si mette davanti o si blocca. Puoi lasciare vuoto." default answer "" buttons {"Fine"} default button 1 with title titolo)
	esegui("nota " & quoted form of ("commento: " & commento))
	esegui("fine")
	display dialog "Grazie, hai finito. Nella finestra appena aperta trovi selezionato un file .zip: rimandalo a chi ti ha chiesto la prova." & return & return & "Poi puoi eliminare il file .zip e la cartella con lo stesso nome." buttons {"OK"} default button 1 with title titolo
end run
'''

if __name__ == "__main__":
    doc = documento()
    s = MODELLO
    for k, v in (("@DOC@", base64.b64encode(doc).decode()), ("@SH@", leggi("prova.sh")), ("@JS@", leggi("prova.js"))): s = s.replace(k, letterale(v))
    s.encode("ascii")  # Editor Script legge male gli accenti nei file di solo testo
    open(os.path.join(QUI, "Prova Word.applescript"), "w", encoding="ascii", newline="\n").write(s)
    print(len(doc), "byte il documento,", len(s), "caratteri il file")
