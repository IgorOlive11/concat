//! Parsing what people type into a cell (and numeric text in formulas).
//!
//! Recognises numbers with thousands separators, percentages, currency, scientific notation,
//! fractions (`1 1/2`), dates (`3/4/2026`, `2026-03-04`, `4-Mar-2026`, `Mar 4, 2026`), times
//! (`10:30`, `10:30:15 PM`) and date-times. [`parse_input`] reads them the en-US way;
//! [`parse_input_in`] reads what someone types in another [`Region`]: its decimal and group
//! separators (`1.234,56`), currency symbol, day-month-year order (`25/09/2026`), month names
//! and AM/PM words.

use crate::date::{DateSystem, serial_from_ymd, time_fraction};
use crate::region::{DateOrder, EN_US, Grouping, Region};
use crate::value::{CellError, Value};

/// A parsed entry: its value and the number format Excel would apply automatically.
#[derive(Clone, Debug, PartialEq)]
pub struct Parsed {
    pub value: Value,
    pub format: Option<&'static str>,
}

/// Interprets typed cell input (not formulas) the en-US way. Text that isn't a number, date,
/// boolean or error stays text. A leading apostrophe forces text. Files and imports use this.
pub fn parse_input(s: &str, sys: DateSystem) -> Parsed {
    parse_input_in(s, sys, &EN_US)
}

/// [`parse_input`] for what a person types in `region`. The formats it returns are canonical
/// format codes (`m/d/yyyy` is the system short date, which the region's display decides).
pub fn parse_input_in(s: &str, sys: DateSystem, region: &Region) -> Parsed {
    if s.is_empty() {
        return Parsed { value: Value::Empty, format: None };
    }
    if let Some(rest) = s.strip_prefix('\'') {
        return Parsed { value: Value::text(rest), format: None };
    }
    let t = s.trim();
    if t.eq_ignore_ascii_case("TRUE") {
        return Parsed { value: Value::Bool(true), format: None };
    }
    if t.eq_ignore_ascii_case("FALSE") {
        return Parsed { value: Value::Bool(false), format: None };
    }
    if let Some(e) = CellError::parse(t) {
        return Parsed { value: Value::Error(e), format: None };
    }
    if let Some((n, f)) = parse_numeric(t, sys, region) {
        return Parsed { value: Value::number(n), format: f };
    }
    Parsed { value: Value::text(s), format: None }
}

/// The canonical spelling of human-entered plain numeric text with regional marks. Validates
/// grouping before translating it; a different decimal convention never silently wins. Leaves
/// dates, fractions, and currencies other than `$` to their existing entry paths.
pub fn canonical_number_input(input: &str, region: &Region) -> Option<String> {
    let t = input.trim();
    let accounting = parenthesized(t);
    let plain = accounting.as_deref().unwrap_or(t);
    if !plain.chars().all(|c| {
        c.is_ascii_digit() || matches!(c, '+' | '-' | 'e' | 'E' | '%' | '$') || c.is_whitespace() || c == region.decimal || region.is_group(c)
    }) || accounting.as_ref().is_some_and(|s| s.strip_prefix('$').map_or(s.as_str(), str::trim_start).starts_with(['-', '+', '(']))
    {
        return None;
    }
    let (_, style) = parse_plain(plain, region)?;
    let mut canonical: String = t.chars().filter(|&c| !region.is_group(c)).map(|c| if c == region.decimal { '.' } else { c }).collect();
    if matches!(style, Some("#,##0" | "#,##0.00")) {
        // Rewrite Indian groups into the canonical three-digit pattern without converting to an
        // f64 and back, so recorded commands preserve the original number and inferred style.
        let start = canonical.find(|c: char| c.is_ascii_digit())?;
        let count = canonical[start..].bytes().take_while(u8::is_ascii_digit).count();
        let (prefix, rest) = canonical.split_at(start);
        let (digits, suffix) = rest.split_at(count);
        let mut grouped = String::with_capacity(canonical.len() + count / 3);
        grouped.push_str(prefix);
        for (i, d) in digits.bytes().enumerate() {
            if i > 0 && (count - i).is_multiple_of(3) {
                grouped.push(',');
            }
            grouped.push(char::from(d));
        }
        grouped.push_str(suffix);
        canonical = grouped;
    }
    Some(canonical)
}

/// What a person typed in `region`, spelled so that [`parse_input`] (the canonical en-US reader
/// that commands, macros and files use) reads the same value and, where it can, the same
/// automatic format: `25/09/2026` in en-GB becomes `9/25/2026`, `05.12.2026` in de-DE
/// `12/5/2026`, `1.234,5` in de-DE `1234.5`. `None` when the input needs no change: both
/// readers agree, or it is a formula or forced text. When the en-US reader would turn the region's
/// text into a number or a numeric date (`1.234` in a region that groups with spaces, `$1.234`
/// where the currency isn't `$`), the input comes back as forced text (`'…`): the value is never
/// guessed in the other convention.
pub fn canonical_typed_input(input: &str, sys: DateSystem, region: &Region) -> Option<String> {
    if input.starts_with(['\'', '=']) {
        return None;
    }
    if let Some(number) = canonical_number_input(input, region) {
        return Some(number);
    }
    let regional = parse_input_in(input, sys, region);
    let us = parse_input(input, sys);
    if regional == us {
        return None;
    }
    if let Value::Number(n) = regional.value {
        let candidates = spellings(n, sys);
        // The same value and automatic format. Otherwise the same value in the same kind of
        // format (a date stays a date, a time a time, a date with a time both), and anything else
        // (a currency the canonical reader doesn't know, `3 €`) the plain number, never a date or
        // time that happens to share its serial.
        let kind = format_kind(regional.format);
        let same = |c: &&String| parse_input(c, sys) == regional;
        let value = |c: &&String| {
            let p = parse_input(c, sys);
            matches!(p.value, Value::Number(m) if m == n) && format_kind(p.format) == kind
        };
        if let Some(c) = candidates.iter().find(same).or_else(|| candidates.iter().find(value)) {
            return Some(c.clone());
        }
        return Some(format!("'{input}"));
    }
    // The region reads text. Quote it only where the en-US reader would make a number out of the
    // same digits; unambiguous words (`Mar 4, 2026`, `TRUE`) keep their canonical meaning.
    let digits_only = !input.chars().any(char::is_alphabetic);
    (canonical_number_input(input, &EN_US).is_some() || (digits_only && matches!(us.value, Value::Number(_)))).then(|| format!("'{input}"))
}

/// The automatic formats a typed date or time gets, by kind.
const DATE_FORMATS: [&str; 5] = ["m/d/yyyy", "yyyy-mm-dd", "d-mmm-yy", "d-mmm", "mmm-yy"];
const TIME_FORMATS: [&str; 4] = ["h:mm", "h:mm:ss", "h:mm AM/PM", "h:mm:ss AM/PM"];

/// What kind of value an automatic format shows.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum FormatKind {
    Other,
    Date,
    Time,
    DateTime,
    Elapsed,
}

fn format_kind(format: Option<&str>) -> FormatKind {
    match format {
        Some(f) if DATE_FORMATS.contains(&f) => FormatKind::Date,
        Some(f) if TIME_FORMATS.contains(&f) => FormatKind::Time,
        Some("m/d/yyyy h:mm") => FormatKind::DateTime,
        Some("[h]:mm:ss") => FormatKind::Elapsed,
        _ => FormatKind::Other,
    }
}

/// Every canonical en-US spelling of a serial for [`canonical_typed_input`]: its time of day, its
/// date where that day exists in the date system (serial 0 is 1 January 1904 in the 1904 system,
/// but no day in the 1900 system), the date with each time (midnight included), the elapsed
/// hours, and the plain number. The caller picks by format, so the order doesn't decide.
fn spellings(n: f64, sys: DateSystem) -> Vec<String> {
    const MON: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let mut out = Vec::new();
    if let Some(dt) = crate::date::datetime_from_serial(sys, n) {
        let (y, m, d) = (dt.year, dt.month, dt.day);
        let mon = MON.get(m.saturating_sub(1) as usize).copied().unwrap_or("Jan");
        let (h, mi, s) = (dt.hour, dt.minute, dt.second);
        let (h12, ap) = (if h % 12 == 0 { 12 } else { h % 12 }, if h < 12 { "AM" } else { "PM" });
        // Seconds with any fraction the serial carries (`10:30:15,5` in de-DE is `10:30:15.5`).
        let ms = dt.milli;
        let sec = if ms == 0 { format!("{s:02}") } else { format!("{s:02}.{}", format!("{ms:03}").trim_end_matches('0')) };
        let times = [format!("{h}:{mi:02}"), format!("{h}:{mi:02}:{sec}"), format!("{h12}:{mi:02} {ap}"), format!("{h12}:{mi:02}:{sec} {ap}")];
        out.extend(times.iter().cloned());
        let day_exists = n >= 1.0 || (sys == DateSystem::D1904 && n >= 0.0);
        if day_exists {
            let dates =
                [format!("{m}/{d}/{y}"), format!("{y:04}-{m:02}-{d:02}"), format!("{d}-{mon}-{y}"), format!("{d}-{mon}"), format!("{mon}-{y}")];
            out.extend(dates.iter().cloned());
            out.extend(dates.iter().flat_map(|date| times.iter().map(move |t| format!("{date} {t}"))));
        }
        let total = (n * 24.0).floor();
        out.push(format!("{total}:{mi:02}:{sec}"));
    }
    out.push(format!("{n}"));
    out
}

/// Numeric text as arithmetic coerces it ("1,000", "50%", "$3", "1/2/2020", "10:00"). en-US:
/// worksheet text coercion does not follow the region.
pub fn parse_number_text(s: &str) -> Option<f64> {
    parse_number_text_in(s, DateSystem::D1900)
}

/// Like [`parse_number_text`], with date text read in the given workbook date system.
pub fn parse_number_text_in(s: &str, sys: DateSystem) -> Option<f64> {
    // Concat: o texto da pessoa esta em portugues. `1.5` com uma casa so pode ser um numero escrito em ingles.
    let t = s.trim();
    let ingles = t
        .trim_start_matches(['-', '+'])
        .split_once('.')
        .is_some_and(|(i, d)| (i.len() > 3 || i.starts_with('0') || d.len() != 3) && i.bytes().chain(d.bytes()).all(|b| b.is_ascii_digit()));
    let br = if ingles { None } else { crate::region::find("pt-BR").and_then(|r| parse_numeric(t, sys, r)) };
    br.or_else(|| parse_numeric(t, sys, &EN_US)).map(|(n, _)| n)
}

/// Whether typed cell input is meant as a formula: it starts with `=`, or, as Lotus 1-2-3 users
/// type it, with `+` or `-` and isn't a number on its own (`+5+4` is `=+5+4`, `-5` the number -5,
/// a lone `+` or `-` text). A leading space or apostrophe makes the input text. Callers parse
/// the formula; a `+` or `-` entry that doesn't parse (`--`) stays text, as in Excel. So does `+`
/// before a time (`+1:30`), while `-1:30` is a formula (rows 1 to 30), as Excel for the web does.
pub fn starts_formula(input: &str) -> bool {
    input.starts_with('=')
        || (input.len() > 1
            && input.starts_with(['+', '-'])
            && parse_number_text(input).is_none()
            && !input.strip_prefix('+').is_some_and(|time| time.contains(':') && parse_number_text(time).is_some()))
}

/// Text that Excel's "Number Stored as Text" check flags: it would be a number if typed (signs,
/// thousands separators, currency, percent, exponent, a parenthesised negative). Dates, times and
/// fractions kept as text are not flagged, as in Excel.
pub fn number_stored_as_text(s: &str) -> Option<f64> {
    let t = s.trim();
    // The same parentheses typed entry reads, accounting forms included: `$(5)`, `(5)%`.
    match parenthesized(t) {
        Some(inner) if inner.strip_prefix('$').map_or(inner.as_str(), str::trim_start).starts_with(['-', '+', '(']) => None,
        Some(inner) => parse_plain(&inner, &EN_US).map(|(n, _)| -n),
        None => parse_plain(t, &EN_US).map(|(n, _)| n),
    }
}

/// Parse regional numeric text, rejecting signed or nested accounting parentheses.
fn parse_numeric(t: &str, sys: DateSystem, r: &Region) -> Option<(f64, Option<&'static str>)> {
    // Parenthesised negatives: (100) = -100, and the accounting forms `$(100)` and `(5)%`.
    if let Some(inner) = parenthesized(t) {
        // Excel reads no sign and no nested parentheses inside: `(-5)`, `($-5)`, `((5))`.
        if inner.strip_prefix('$').map_or(inner.as_str(), str::trim_start).starts_with(['-', '+', '(']) {
            return None;
        }
        let parsed = parse_plain(&inner, r).or_else(|| parse_fraction(&inner, r).map(|n| (n, Some("# ?/?"))));
        return parsed.map(|(n, f)| (-n, f));
    }
    parse_unparenthesised(t, sys, r)
}

/// Try regional numbers, mixed fractions and date/time text without accounting parentheses.
fn parse_unparenthesised(t: &str, sys: DateSystem, r: &Region) -> Option<(f64, Option<&'static str>)> {
    if t.is_empty() {
        return None;
    }
    if let Some(parsed) = parse_plain(t, r) {
        return Some(parsed);
    }
    if let Some(res) = parse_fraction(t, r) {
        return Some((res, Some("# ?/?")));
    }
    if let Some(res) = parse_datetime(t, sys, r) {
        return Some(res);
    }
    None
}

/// The number inside accounting parentheses, as plain text: `(5)` gives `5`. A dollar sign may
/// stand before them (`$(5)` reads as `($5)`) and a percent sign after them (`(5)%` reads as
/// `(5%)`), with spaces around either. The caller reads only a plain number or a fraction from it.
fn parenthesized(t: &str) -> Option<String> {
    let (currency, rest) = match t.strip_prefix('$') {
        Some(r) => ("$", r.trim_start()),
        None => ("", t),
    };
    let rest = rest.strip_prefix('(')?;
    let (body, percent) = match rest.strip_suffix(')') {
        Some(b) => (b, ""),
        None => (rest.strip_suffix('%')?.trim_end().strip_suffix(')')?, "%"),
    };
    Some(format!("{currency}{}{percent}", body.trim()))
}

/// Digit groups of an integer part, accepted when they follow the region's grouping.
fn groups_ok(groups: &[&str], grouping: Grouping) -> bool {
    let (Some(first), Some(last)) = (groups.first(), groups.last()) else { return false };
    if first.is_empty() || first.len() > 3 {
        return false;
    }
    // `1.5e3` in a region that groups with `.` is not 1 and 5e3: every group is digits.
    if !groups.iter().all(|g| g.bytes().all(|b| b.is_ascii_digit())) {
        return false;
    }
    let thousands = groups.iter().skip(1).all(|g| g.len() == 3);
    match grouping {
        Grouping::None => false,
        Grouping::Thousands => thousands,
        // Indian: 12,34,567. The thousands pattern is read too.
        Grouping::Indian => {
            let middle = groups.get(1..groups.len().saturating_sub(1)).unwrap_or(&[]);
            thousands || (first.len() <= 2 && last.len() == 3 && middle.iter().all(|g| g.len() == 2))
        }
    }
}

/// Signs, currency, group separators, percent, exponent.
fn parse_plain(t: &str, r: &Region) -> Option<(f64, Option<&'static str>)> {
    let mut s = t;
    let mut neg = false;
    let mut currency = false;
    let mut percent = false;
    if let Some(rest) = s.strip_prefix('-') {
        neg = true;
        s = rest.trim_start();
    } else if let Some(rest) = s.strip_prefix('+') {
        s = rest.trim_start();
    }
    if r.currency_first() {
        if let Some(rest) = s.strip_prefix(r.currency) {
            currency = true;
            s = rest.trim_start();
            if !neg && let Some(rest2) = s.strip_prefix('-') {
                neg = true;
                s = rest2;
            }
        }
    } else if let Some(rest) = s.trim_end().strip_suffix(r.currency) {
        currency = true;
        s = rest.trim_end();
    }
    if let Some(rest) = s.strip_suffix('%') {
        percent = true;
        s = rest.trim_end();
    }
    // Excel reads `$5` and `5%` but not `$5%`.
    if s.is_empty() || currency && percent {
        return None;
    }
    // Where the decimal is not a point, a point is only valid as a group separator.
    if r.decimal != '.' && s.contains('.') && !r.is_group('.') {
        return None;
    }
    let has_sep = s.chars().any(|c| r.is_group(c));
    let digits: String = if has_sep {
        // Group separators must split the integer part into valid groups.
        let (int, frac) = s.split_once(r.decimal).map_or((s, None), |(a, b)| (a, Some(b)));
        let groups: Vec<&str> = int.split(|c| r.is_group(c)).collect();
        if !groups_ok(&groups, r.grouping) {
            return None;
        }
        let mut d = groups.concat();
        if let Some(f) = frac {
            d.push('.');
            d.push_str(f);
        }
        d
    } else if r.decimal == '.' {
        s.to_string()
    } else {
        s.replacen(r.decimal, ".", 1)
    };
    let b = digits.as_bytes();
    if !b.iter().all(|c| c.is_ascii_digit() || matches!(c, b'.' | b'e' | b'E' | b'+' | b'-')) {
        return None;
    }
    if !b.first().is_some_and(|c| c.is_ascii_digit() || *c == b'.') {
        return None;
    }
    let mut n: f64 = digits.parse().ok()?;
    if !n.is_finite() {
        return None;
    }
    let sci = digits.contains(['e', 'E']);
    if percent {
        n /= 100.0;
    }
    if neg {
        n = -n;
    }
    let decimals = digits.contains('.');
    let fmt = if currency {
        Some(if decimals { r.currency_format } else { r.currency_format_int })
    } else if percent {
        Some(if decimals { "0.00%" } else { "0%" })
    } else if sci {
        Some("0.00E+00")
    } else if has_sep {
        Some(if decimals { "#,##0.00" } else { "#,##0" })
    } else {
        None
    };
    Some((n, fmt))
}

/// The whole part of a mixed fraction, with the region's separators (`1.000` is a thousand in
/// de-DE). Regions with a point decimal read it as before.
fn whole_part(s: &str, r: &Region) -> Option<f64> {
    if r.decimal == '.' {
        return plain_number(s, false);
    }
    match parse_plain(s, r)? {
        (n, None | Some("#,##0" | "#,##0.00")) => Some(n),
        _ => None,
    }
}

/// A plain ASCII number: digits, with an optional `.digits` fraction when `frac` is set. Rejects
/// `nan`, `inf`, signs and exponents that `f64::from_str` would accept, and digits too many for a
/// finite number (#2163).
fn plain_number(s: &str, frac: bool) -> Option<f64> {
    let (int, dec) = match s.split_once('.') {
        Some((i, d)) if frac => (i, Some(d)),
        _ => (s, None),
    };
    let digits = |x: &str| !x.is_empty() && x.bytes().all(|c| c.is_ascii_digit());
    if !digits(int) || dec.is_some_and(|d| !digits(d)) {
        return None;
    }
    s.parse().ok().filter(|x: &f64| x.is_finite())
}

/// `1/2` (only with a whole part, else it's a date), `1 1/2`, `0 3/4`.
fn parse_fraction(t: &str, r: &Region) -> Option<f64> {
    let (whole, frac) = t.split_once(' ')?;
    let neg = whole.starts_with('-');
    let w = whole_part(whole.trim_start_matches('-'), r)?;
    let (a, b) = frac.trim().split_once('/')?;
    let a = plain_number(a, false)?;
    let b = plain_number(b, false)?;
    if b == 0.0 || !w.is_finite() {
        return None;
    }
    let v = w + a / b;
    if !v.is_finite() {
        return None;
    }
    Some(if neg { -v } else { v })
}

/// Strips an AM/PM word from a lowercase time: the region's, `am`/`pm`, or a bare `a`/`p`
/// after the time. CJK regions put the word before the time (`午後3:30`).
fn split_ampm(lower: &str, r: &Region) -> (String, Option<bool>) {
    let region_am = r.am_pm[0].to_lowercase();
    let region_pm = r.am_pm[1].to_lowercase();
    let words: [(&str, bool); 4] = [(&region_am, false), (&region_pm, true), ("am", false), ("pm", true)];
    for (w, pm) in words {
        // Only a non-ASCII word (`午後`) may come first.
        let stripped = lower.strip_suffix(w).or_else(|| if w.is_ascii() { None } else { lower.strip_prefix(w) });
        if let Some(b) = stripped {
            return (b.trim().to_string(), Some(pm));
        }
    }
    if let Some(b) = lower.strip_suffix('a') {
        return (b.trim().to_string(), Some(false));
    }
    if let Some(b) = lower.strip_suffix('p') {
        return (b.trim().to_string(), Some(true));
    }
    (lower.to_string(), None)
}

/// Time part: `h:mm`, `h:mm:ss`, `h:mm:ss.000`, `h AM`, with optional AM/PM.
fn parse_time(t: &str, r: &Region) -> Option<(f64, bool, bool)> {
    let lower = t.trim().to_lowercase();
    let (body, ampm) = split_ampm(&lower, r);
    let body = if r.time_sep == ':' { body } else { body.replace(r.time_sep, ":") };
    let parts: Vec<&str> = body.split(':').collect();
    if parts.len() == 1 && ampm.is_none() {
        return None;
    }
    if parts.len() > 3 || parts.iter().any(|p| p.is_empty() || p.starts_with('+')) {
        return None;
    }
    let mut h = plain_number(parts.first()?, false)?;
    let m = parts.get(1).map_or(Some(0.0), |p| plain_number(p, false))?;
    let s = match parts.get(2) {
        None => 0.0,
        Some(p) if r.decimal == '.' => plain_number(p, true)?,
        Some(p) => plain_number(&p.replacen(r.decimal, ".", 1), true)?,
    };
    if m >= 60.0 || s >= 60.0 || h < 0.0 || m < 0.0 || s < 0.0 {
        return None;
    }
    if let Some(pm) = ampm {
        if !(0.0..=12.0).contains(&h) {
            return None;
        }
        if h == 12.0 {
            h = 0.0;
        }
        if pm {
            h += 12.0;
        }
    } else if h >= 10000.0 {
        return None;
    }
    Some((time_fraction(h, m, s), parts.len() == 3, ampm.is_some()))
}

/// A two-digit year is 20xx below 30, else 19xx.
fn full_year(y: i64, digits: usize) -> i64 {
    if digits <= 2 { if y < 30 { 2000 + y } else { 1900 + y } } else { y }
}

/// Words that join the parts of a long date in some regions (`25 de septiembre de 2026`).
fn is_connector(w: &str, r: &Region) -> bool {
    let w = w.to_lowercase();
    (matches!(r.tag, "es-ES" | "pt-BR" | "pt-PT") && matches!(w.as_str(), "de" | "del")) || (r.tag == "ru-RU" && matches!(w.as_str(), "г" | "г."))
}

/// Read regional numeric or named-month dates into a workbook-system serial and canonical format.
fn parse_date(t: &str, sys: DateSystem, r: &Region) -> Option<(f64, &'static str)> {
    let t = t.trim().trim_end_matches(',');
    let num = |s: &str| {
        let s = s.trim();
        if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        s.parse::<i64>().ok()
    };
    let month_name = |s: &str| r.month_from_name(s);
    let seps: &[char] = &['/', '-', '.'];
    let parts: Vec<&str> = t.split(seps).collect();
    if parts.len() == 3 {
        let (a, b, c) = (parts.first()?.trim(), parts.get(1)?.trim(), parts.get(2)?.trim());
        // Year first: ISO yyyy-mm-dd or yyyy/mm/dd.
        if a.len() == 4
            && let (Some(y), Some(m), Some(d)) = (num(a), num(b), num(c))
        {
            // A year-first region typing its own short date keeps the system short date.
            let own = r.date_order == DateOrder::Ymd && t.contains(r.date_sep) && r.date_sep != '-';
            let fmt = if own { "m/d/yyyy" } else { "yyyy-mm-dd" };
            return valid_ymd(sys, y, m, d).map(|s| (s, fmt));
        }
        if let (Some(x), Some(y), Some(z)) = (num(a), num(b), num(c)) {
            let (m, d, yy, ydigits) = match r.date_order {
                DateOrder::Mdy => (x, y, z, c.len()),
                DateOrder::Dmy => (y, x, z, c.len()),
                DateOrder::Ymd => (y, z, x, a.len()),
            };
            return valid_ymd(sys, full_year(yy, ydigits), m, d).map(|s| (s, "m/d/yyyy"));
        }
        // 4-Mar-2026
        if let (Some(d), Some(m), Some(y)) = (num(a), month_name(b), num(c)) {
            return valid_ymd(sys, full_year(y, c.len()), m as i64, d).map(|s| (s, "d-mmm-yy"));
        }
    }
    if parts.len() == 2 {
        let (a, b) = (parts.first()?.trim(), parts.get(1)?.trim());
        // A date without a year is in the current year (what Excel does). A name is accepted
        // with a day or a year.
        if let (Some(x), Some(y)) = (num(a), num(b)) {
            let (m, d) = match r.date_order {
                DateOrder::Dmy => (y, x),
                DateOrder::Mdy | DateOrder::Ymd => (x, y),
            };
            if (1..=12).contains(&m) && (1..=31).contains(&d) {
                return valid_ymd(sys, current_year(), m, d).map(|s| (s, "d-mmm"));
            }
            // month/yyyy (and yyyy/month in year-first regions).
            if b.len() == 4 && (1..=12).contains(&x) {
                return valid_ymd(sys, y, x, 1).map(|s| (s, "mmm-yy"));
            }
            if a.len() == 4 && r.date_order == DateOrder::Ymd && (1..=12).contains(&y) {
                return valid_ymd(sys, x, y, 1).map(|s| (s, "mmm-yy"));
            }
        }
        if let (Some(d), Some(m)) = (num(a), month_name(b)) {
            return valid_ymd(sys, current_year(), m as i64, d).map(|s| (s, "d-mmm"));
        }
        if let (Some(m), Some(y)) = (month_name(a), num(b)) {
            return valid_ymd(sys, full_year(y, b.len()), m as i64, 1).map(|s| (s, "mmm-yy"));
        }
    }
    // "Mar 4, 2026" / "March 4 2026" / "4 March 2026" / "25 de septiembre de 2026" / "25. září 2026"
    let day_dot = r.date_sep == '.';
    let words: Vec<&str> = t.split([' ', ',']).filter(|w| !w.is_empty() && !is_connector(w, r)).collect();
    if let [w0, w1, w2] = words.as_slice() {
        let num_w = |w: &str| if day_dot { num(w.trim_end_matches('.')) } else { num(w) };
        // Two-digit years follow the same 2029 rule as the dashed forms above.
        let year_w = |w: &str| num_w(w).map(|y| full_year(y, w.trim_end_matches('.').len()));
        if let (Some(m), Some(d), Some(y)) = (month_name(w0), num_w(w1), year_w(w2)) {
            return valid_ymd(sys, y, m as i64, d).map(|s| (s, "d-mmm-yy"));
        }
        if let (Some(d), Some(m), Some(y)) = (num_w(w0), month_name(w1), year_w(w2)) {
            return valid_ymd(sys, y, m as i64, d).map(|s| (s, "d-mmm-yy"));
        }
    }
    None
}

fn valid_ymd(sys: DateSystem, y: i64, m: i64, d: i64) -> Option<f64> {
    // Dates before 1900 stay text (`DATE()` would add 1900 to such a year).
    if !(1..=12).contains(&m) || d < 1 || y < 1900 {
        return None;
    }
    let max = crate::date::days_in_month_in(sys, y as i32, m as u32) as i64;
    if d > max {
        return None;
    }
    serial_from_ymd(sys, y, m, d)
}

/// The year used for dates typed without one, from the system clock (browser clock on wasm).
/// Falls back to 2026 only when no clock is available.
pub fn current_year() -> i64 {
    if let Some(ms) = crate::date::unix_now_ms() {
        let days = (ms / 86_400_000.0).floor() as i64;
        return crate::date::civil_from_days(days).0 as i64;
    }
    2026
}

/// Read regional dates, times or bounded date/time tails without quadratic prefix retries.
fn parse_datetime(t: &str, sys: DateSystem, r: &Region) -> Option<(f64, Option<&'static str>)> {
    if let Some((tf, secs, ampm)) = parse_time(t, r) {
        let f = match (secs, ampm) {
            // 24 hours or more: elapsed hours, so 25:00 shows as 25:00:00, not 1:00.
            _ if tf >= 1.0 => "[h]:mm:ss",
            (false, false) => "h:mm",
            (true, false) => "h:mm:ss",
            (false, true) => "h:mm AM/PM",
            (true, true) => "h:mm:ss AM/PM",
        };
        return Some((tf, Some(f)));
    }
    if let Some((d, f)) = parse_date(t, sys, r) {
        return Some((d, Some(f)));
    }
    // date + time: split at the last space(s) before a time-looking tail. Only splits where the
    // tail could be a time are tried: a long tail can't parse, so this stays linear in the text
    // instead of reparsing every prefix for every space (one long text field quadratic).
    for (i, _) in t.match_indices(' ') {
        let Some(b) = t.get(i + 1..) else { continue };
        let bytes = b.as_bytes();
        let time_start = bytes.first().is_some_and(u8::is_ascii_digit) || r.am_pm.iter().any(|word| !word.is_ascii() && b.starts_with(word));
        if b.len() > 36 || !time_start || !b.contains(r.time_sep) {
            continue;
        }
        if let (Some((d, _)), Some((tf, _, _))) = (t.get(..i).and_then(|a| parse_date(a, sys, r)), parse_time(b, r)) {
            return Some((d + tf, Some("m/d/yyyy h:mm")));
        }
    }
    None
}
