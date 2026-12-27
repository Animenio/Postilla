//! Confronto tollerante tra il testo estratto dal PDF e quello del file Word.

use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

/// Riduce un carattere a ciò che conta: niente spazi, trattini, accenti, legature, maiuscole.
pub fn norm_char(c: char) -> impl Iterator<Item = char> {
    std::iter::once(c).nfkd().flat_map(|c| {
        let c = match c {
            '\u{2018}' | '\u{2019}' | '\u{201B}' => '\'',
            '\u{201C}' | '\u{201D}' | '\u{201E}' => '"',
            c => c,
        };
        let skip = c.is_whitespace()
            || is_combining_mark(c)
            || matches!(c, '-' | '\u{AD}' | '\u{2010}'..='\u{2015}' | '\u{2212}' | '\u{200B}'..='\u{200D}');
        (!skip).then_some(c).into_iter().flat_map(char::to_lowercase)
    })
}

pub fn norm(s: &str) -> Vec<char> {
    s.chars().flat_map(norm_char).collect()
}

/// Posizione di `needle` in `hay`; tra più occorrenze sceglie quella col contesto più simile.
pub fn locate(hay: &[char], needle: &[char], before: &[char], after: &[char]) -> Option<usize> {
    if needle.is_empty() || needle.len() > hay.len() {
        return None;
    }
    (0..=hay.len() - needle.len())
        .filter(|&i| hay[i] == needle[0] && hay[i..i + needle.len()] == *needle)
        .map(|i| {
            let b = hay[..i].iter().rev().zip(before.iter().rev()).take_while(|(a, b)| a == b).count();
            let a = hay[i + needle.len()..].iter().zip(after).take_while(|(a, b)| a == b).count();
            (a + b, i)
        })
        .max_by_key(|&(score, i)| (score, std::cmp::Reverse(i)))
        .map(|(_, i)| i)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pdf_and_word_text_match() {
        assert_eq!(norm("L\u{2019}ef\u{FB01}cacia  è inter-\nnazionale"), norm("l'efficacia e\u{300} internazionale"));
    }

    #[test]
    fn context_picks_the_right_occurrence() {
        let h = norm("il dato uno. poi il dato due. e il dato tre.");
        let i = locate(&h, &norm("dato"), &norm("poi il "), &norm(" due")).unwrap();
        assert_eq!(h[i..i + 7].iter().collect::<String>(), "datodue");
    }
}
