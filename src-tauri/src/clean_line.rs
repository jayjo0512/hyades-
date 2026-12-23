//! Makes build output easy to read.
//!
//! Tauri asks cargo for colors and a progress bar. Those come through as
//! codes meant for a Terminal ("[1m[92m") and would show up as junk letters.

/// The line as you'd see it in a Terminal: no color codes, and only the
/// last thing drawn when a progress bar kept writing over itself.
pub fn clean(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '\u{1b}' {
            out.push(c);
            continue;
        }
        match chars.next() {
            // "ESC [ ... letter": colors, clear the line, move the cursor.
            Some('[') => {
                for c in chars.by_ref() {
                    if ('@'..='~').contains(&c) {
                        break;
                    }
                }
            }
            // "ESC ] ... BEL" or "ESC ] ... ESC \": links and window titles.
            Some(']') => {
                while let Some(c) = chars.next() {
                    if c == '\u{7}' {
                        break;
                    }
                    if c == '\u{1b}' {
                        chars.next();
                        break;
                    }
                }
            }
            _ => {}
        }
    }
    out.split('\r').rev().find(|part| !part.trim().is_empty()).unwrap_or("").trim_end().to_string()
}

/// Cargo prints everything as "error output", even "Compiling" and
/// "Finished", so go by what the line says before painting it red.
pub fn is_problem(clean_line: &str) -> bool {
    let l = clean_line.trim_start().to_lowercase();
    l.starts_with("error") || l.starts_with("npm err") || l.contains("panicked at") || l.contains("command not found")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_out_the_color_codes() {
        assert_eq!(clean("\u{1b}[1m\u{1b}[92m     Running\u{1b}[0m `target/debug/demo`"), "     Running `target/debug/demo`");
        assert_eq!(clean("\u{1b}]8;;https://x.y\u{1b}\\link\u{1b}]8;;\u{7} café"), "link café");
    }

    #[test]
    fn keeps_only_the_last_step_of_a_progress_bar() {
        assert_eq!(clean("  Building [==> ] 1/9: a   \r  Building [===>] 2/9: b   \r\u{1b}[K   Compiling open v5"), "   Compiling open v5");
    }

    #[test]
    fn leaves_plain_and_empty_lines_alone() {
        assert_eq!(clean("  --> src/lib.rs:12:5"), "  --> src/lib.rs:12:5");
        assert_eq!(clean(""), "");
        assert_eq!(clean("Windows line\r"), "Windows line");
    }

    #[test]
    fn only_real_problems_are_red() {
        for good in ["   Compiling demo v0.1.0", "    Finished `dev` profile", "warning: unused variable", "   Compiling thiserror v2.0.0"] {
            assert!(!is_problem(good), "{good}");
        }
        for bad in ["error[E0425]: cannot find value", "error: could not compile `demo`", "npm error code ENOENT", "thread 'main' panicked at src/main.rs:3:5"] {
            assert!(is_problem(bad), "{bad}");
        }
    }
}
