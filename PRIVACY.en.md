# Postilla privacy policy

Last updated: 1 January 2027 · [Versione italiana](PRIVACY.md)

**Postilla does not collect personal data.** It has no accounts, advertising, usage statistics or tracking. The developer does not receive your documents, your notes or information about how you use the app, except for what you choose to send.

## What stays on your device

On a Mac, the data that is in `%APPDATA%\it.postilla.app` below is in `~/Library/Application Support/it.postilla`; in the Mac App Store version it is in `~/Library/Containers/it.postilla`.

The Mac App Store version only sees the files and folders you choose. The permission for a folder stays on this Mac, in the file `accessi.json` among that data, and lets Postilla save notes next to your documents without asking every time. If you delete the file, it asks again.

- **Documents**: Postilla reads only the ones you open, and changes their text only when you use "Edit" or "Apply". If you agree to the search on your PC, it reads the names and dates of the PDF and Word files in the folders you choose, not their contents. You can withdraw consent from the same window. For the documents of a research project, and for files that might be the ones you moved, it also computes a fingerprint, to recognise them.
- **Notes, evidence and versions**: they are kept in files next to the document (`.note.json`, `.ricerca.json` and `.postilla`). In the web version they are kept in the browser's storage.
- **Temporary copies of Word files (Windows only)**: to show a Word document, Postilla keeps a PDF copy of it in `%LOCALAPPDATA%\it.postilla.app\pdf`. It contains all the text. Copies created more than 30 days ago are deleted when you open a new or changed Word file; you can delete them sooner in Settings > Documents.
- **Pages of Word files used in Notes and projects (Windows only)**: when you take notes or collect evidence from a Word file, Postilla keeps its pages as a PDF in `%APPDATA%\it.postilla.app\ricerca-pagine`, so that page and line numbers stay valid. They contain all the text and are not deleted automatically.
- **Research projects**: name, researcher code, categories and the list of documents with their location are kept in `%APPDATA%\it.postilla.app\progetti`. Deleted projects go to the `eliminati` subfolder and are not erased automatically.
- **Coding by several researchers**: frozen or imported codings and the decisions made in the comparison are kept in the same folder, in `<project>.codifiche` (on the web, in the browser's storage). A `.postilla-codifica` file contains quotes, notes, the researcher code, times and the history of changes: look at it before giving it to anyone. With independent coding, Postilla writes every change to your evidence in the `.ricerca.json` file, with date and code. Hiding other people's evidence is meant to avoid being influenced; it is not a protection: anyone who has the files can read them.
- **Working time**: if you turn it on, Postilla counts how long you work on a document and writes it in its `.ricerca.json` file. It does not record what you press or what you look at.
- **Copies and exports**: the copy of a project (`.postilla-ricerca`) and the exports contain quotes, notes, the researcher code and times; the copy also contains the documents, if you ask for it. Look at them before giving them to anyone.
- **Cloud folders (Windows and Mac)**: when you open "Save to the cloud", Postilla looks for the folders of Google Drive, OneDrive and similar services. It reads their location, not their contents.
- **Preferences**: language, style, window position, last position, open and recent documents and those listed in “My notes”, the labels, the name you choose for comments, the note or evidence you are writing, categories and researcher code, and the Undo history, which may contain the text of notes and evidence. On Windows they are kept in `%APPDATA%\it.postilla.app`.
- **Evidence you ask your AI to find**: the text you offered it, the categories and the suggested passages are kept in `%APPDATA%\it.postilla.app\richieste-ai` (on the web, in the browser's storage) until you have accepted or discarded them all, or until you withdraw the request.
- **Connection with your AI (Windows and Mac)**: the first time an AI connects, Postilla records it in `%APPDATA%\it.postilla.app\ai-collegata.json`, so that it does not suggest connecting it again. The file says only this, not which AI it was or what it read. If you delete it, Postilla suggests it again until an AI connects once more.
- **Report in progress (Windows and Mac)**: if you ask your AI to help you report a problem, the text is kept in `%APPDATA%\it.postilla.app\segnalazione.json` until you send it.
- **Light sensor**: if you turn on "Auto", the reading is used only to adjust the theme and is not stored.

## When Postilla uses the network

- **Translation (Windows and Mac)**: it downloads from Mozilla the list of languages and, when you ask, the models. Translation happens on your PC: the text is not sent. Mozilla receives the technical data of every connection, such as the IP address: see [its privacy notice](https://www.mozilla.org/privacy/).
- **Web version**: the page is hosted by GitHub, which receives the technical data of the connection: see [its privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).
- **Problem reports**: "Report a problem" opens your email program or GitHub with the text already written: Postilla sends nothing, you do. If you leave the box ticked, it adds the version of Postilla and of Windows, the Mac or the browser, the language, mode, style, window size, type of open document and the latest errors, without paths, file names or quotes: you see them first. The email reaches the developer of Postilla, with your address, and is used only to understand the problem and reply to you. On GitHub the report is public.
- **Suggestions, versions and code**: the buttons in Settings open GitHub in the browser. What you write in suggestions is public. Postilla does not check for updates by itself.

## Saving to the cloud

"Save to the cloud" copies the file you choose to a folder on your PC. Your cloud program sends it to the internet, not Postilla, which has no access to your account. The same applies to documents you already keep in one of those folders, with their notes and versions. From then on, the privacy policy of the service you use applies.

## Your notes and AI

Postilla does not contain an AI and sends nothing to AI services. The "Copy for AI" button at the top and `Ctrl+Shift+C` copy the notes to the clipboard (if no AI has ever connected, the button first asks what you prefer): you decide whether and where to paste them. From then on, the privacy policy of the service you use applies.

"Connect your AI" lets the AI you choose read the notes and the text of the documents open in Postilla's tabs, even when Postilla is closed, and write the replies. If you press "Ask your AI" in a research project, it also reads the text and the categories you chose and can suggest passages: nothing enters your evidence until you accept it. The message for an AI that is not connected contains that text: you paste it, wherever you want. If you report a problem with Postilla, the AI can also read what you wrote there and prepare the text. What the AI reads reaches the service that provides it. Postilla does not connect to the internet for this and receives nothing. The connection gives access only to this, but an AI that works on your PC may have other permissions, which you decide in its program. To show you which AIs you have and whether they are connected, Postilla reads, on your computer, the settings files of ChatGPT and Codex (`.codex/config.toml`), Claude Code (`.claude.json`) and Gemini CLI (`.gemini/settings.json`); it changes only the “postilla” entry, and only when you press a button. It does not keep or send what they contain. To disconnect an AI, use “Disconnect” in Settings > AI; if you connected it with the message, ask it to remove “postilla” from its MCP servers.

## Deleting your data

Delete the note files, the evidence files and the projects next to your documents. On Windows, also delete `Postilla.exe` and the folders `%APPDATA%\it.postilla.app` and `%LOCALAPPDATA%\it.postilla.app`, which contain preferences, temporary copies and downloaded languages. On a Mac, delete Postilla and, in your user's `Library` folder, `Application Support/it.postilla`, `Caches/it.postilla` and `WebKit/it.postilla`; if you got it from the Mac App Store, `Containers/it.postilla`. In the web version, delete the site's data from the browser.

## Contact

Privately: if "Report a problem", in Settings > About, shows an email address, you can write there. Publicly: [github.com/Animenio/Postilla/issues](https://github.com/Animenio/Postilla/issues). The page is public: do not write personal data there.
