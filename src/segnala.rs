//! Segnalazione di un problema: prepara l'email o la pagina di GitHub già scritta. A inviarla è l'utente.

/// Dove arrivano le email: l'unica riga di `posta.txt`. È pubblico. Se il file è vuoto resta solo GitHub.
const POSTA: &str = include_str!("../posta.txt");
/// Oltre questa lunghezza Windows e molti programmi di posta tagliano l'indirizzo.
const MASSIMO: usize = 2000;

pub fn posta() -> &'static str {
    valida(POSTA)
}

fn valida(a: &str) -> &str {
    let a = a.trim_start_matches('\u{feff}').trim();
    let buona = a.split_once('@').is_some_and(|(chi, dove)| !chi.is_empty() && dove.contains('.') && !dove.contains('@'))
        && a.bytes().all(|b| b.is_ascii_alphanumeric() || b"@._-+".contains(&b));
    if buona { a } else { "" }
}

fn codifica(s: &str) -> String {
    s.replace("\r\n", "\n").replace('\n', "\r\n").bytes().map(|b| match b {
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => (b as char).to_string(),
        _ => format!("%{b:02X}"),
    }).collect()
}

/// L'indirizzo da aprire. Titolo e testo sono solo contenuto: ogni carattere particolare è codificato,
/// quindi non possono cambiare destinazione né aggiungere campi.
/// `false` se il testo era troppo lungo e al suo posto c'è `breve`.
pub fn indirizzo(posta: &str, dove: &str, titolo: &str, testo: &str, breve: &str) -> Result<(String, bool), String> {
    let titolo: String = titolo.chars().filter(|c| !c.is_control()).take(100).collect();
    let fai = |t: &str| match dove {
        "email" if !posta.is_empty() => Ok(format!("mailto:{posta}?subject={}&body={}", codifica(&format!("[Postilla] {titolo}")), codifica(t))),
        "github" => Ok(format!("https://github.com/Animenio/Postilla/issues/new?template=problema.yml&title={}&cosa={}", codifica(&titolo), codifica(t))),
        _ => Err("Pagina non prevista".to_string()),
    };
    let u = fai(testo)?;
    if u.len() <= MASSIMO { Ok((u, true)) } else { Ok((fai(breve)?, false)) }
}

#[cfg(test)]
mod tests {
    use super::*;
    const A: &str = "prova@example.com";

    #[test]
    fn text_cannot_change_the_destination() {
        let (u, intero) = indirizzo(A, "email", "a&cc=x@y.it\r\nBcc: z", "riga 1\nriga \"2\" & bcc=q@w.it è", "").unwrap();
        assert!(intero);
        assert_eq!(u, "mailto:prova@example.com?subject=%5BPostilla%5D%20a%26cc%3Dx%40y.itBcc%3A%20z&body=riga%201%0D%0Ariga%20%222%22%20%26%20bcc%3Dq%40w.it%20%C3%A8");
        let (u, _) = indirizzo(A, "github", "t", "x\" & calc.exe #", "").unwrap();
        assert_eq!(u, "https://github.com/Animenio/Postilla/issues/new?template=problema.yml&title=t&cosa=x%22%20%26%20calc.exe%20%23");
        assert!(indirizzo(A, "https://altrove.it", "t", "x", "").is_err());
    }

    #[test]
    fn long_text_goes_through_the_clipboard() {
        let (u, intero) = indirizzo(A, "email", &"è".repeat(300), &"x".repeat(3000), "incolla").unwrap();
        assert!(!intero && u.ends_with("&body=incolla") && u.len() <= MASSIMO);
    }

    #[test]
    fn without_a_valid_address_there_is_no_email() {
        assert_eq!(valida("\u{feff} prova@example.com \r\n"), A);
        for a in ["", "prova", "a@b", "@example.com", "a@b.it?cc=c@d.it", "a@b.it\nc@d.it", "a b@c.it"] { assert_eq!(valida(a), "", "{a}"); }
        assert!(indirizzo("", "email", "t", "x", "").is_err());
        assert!(POSTA.trim().is_empty() || !posta().is_empty(), "posta.txt contiene un indirizzo non valido");
    }
}
