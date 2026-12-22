//! The game account a picture was played on: during play the game writes "UID: <12 digits>" at the bottom right of its
//! window, in its own font. Its size and place follow the window's height alone, so nothing is searched for: every digit
//! is drawn where it would stand and compared. A digit that isn't sure makes the whole number unread; none is guessed.

use crate::gizmos::Font;
use alogs_pil::{Image, Mode};

/// The game's screen is 2700 units high; the text is 34.4 of them, ends 114 from the right edge, and is centred 20 above the
/// bottom.
const UNITS: f64 = 2700.0;
const SIZE: f64 = 34.4;
const RIGHT: f64 = 114.0;
const MIDDLE: f64 = 20.0;
const DIGITS: usize = 12;
/// Each digit fits at least this well, and the number leads any other by this much (reads of real pictures: docs/picture-reader.md).
pub const SURE: (f64, f64) = (0.55, 0.08);
/// ... and "UID:" stands in front of it, so it has no more digits than these.
pub const LABEL_SURE: f64 = 0.5;
/// A picture lower than this shows the digits too small.
const LEAST_HEIGHT: usize = 700;

#[derive(Debug, Clone, PartialEq)]
pub struct Uid {
    pub digits: String,
    /// The worst digit's fit, the smallest lead over another number, and the label's fit.
    pub score: f64,
    pub margin: f64,
    pub label: f64,
}
impl Uid {
    pub fn sure(&self) -> bool {
        self.score >= SURE.0 && self.margin >= SURE.1 && self.label >= LABEL_SURE
    }
}

/// Text as it is drawn: light, with a dark line around it. Mean 0, length 1.
struct Stamp {
    w: usize,
    h: usize,
    ink: Vec<f32>,
}
/// Quarters of a pixel a letter can stand at.
const PHASES: usize = 4;
/// Rows above and below a digit that are compared too.
const ROWS: f64 = 1.5;

fn stamp(font: &Font, text: &str, s: f64, fx: f64, fy: f64, cap: f64) -> Option<Stamp> {
    let width = font.width(text)? * s;
    let (w, h) = ((width + fx).ceil() as usize, (cap * s + 2.0 * ROWS + fy).ceil() as usize);
    let mut ink = vec![0f32; w * h];
    for (i, v) in ink.iter_mut().enumerate() {
        let (px, py) = ((i % w) as f64, (i / w) as f64);
        for k in 0..16 {
            let x = (px + (f64::from(k % 4) + 0.5) / 4.0 - fx) / s;
            let y = cap - (py + (f64::from(k / 4) + 0.5) / 4.0 - fy - ROWS) / s;
            let d = font.distance(text, x, y);
            *v += if d >= 0.5 { 1.0 } else if d >= 0.26 { -0.55 } else { 0.0 };
        }
    }
    let mean = ink.iter().sum::<f32>() / ink.len() as f32;
    ink.iter_mut().for_each(|v| *v -= mean);
    let length = ink.iter().map(|v| v * v).sum::<f32>().sqrt().max(1e-6);
    ink.iter_mut().for_each(|v| *v /= length);
    Some(Stamp { w, h, ink })
}
fn fit(page: &Image, stamp: &Stamp, x: i64, y: i64) -> f64 {
    if x < 0 || y < 0 || x as usize + stamp.w > page.width || y as usize + stamp.h > page.height {
        return -1.0;
    }
    let (mut a, mut aa, mut ab) = (0f32, 0f32, 0f32);
    for j in 0..stamp.h {
        let line = &page.data[(y as usize + j) * page.width + x as usize..][..stamp.w];
        for (p, q) in line.iter().zip(&stamp.ink[j * stamp.w..]) {
            let p = f32::from(*p);
            a += p;
            aa += p * p;
            ab += p * q;
        }
    }
    let n = (stamp.w * stamp.h) as f32;
    // flat pixels fit nothing: a little is added to how much they differ
    f64::from(ab / ((aa - a * a / n).max(0.0) + n * 9.0).sqrt())
}

/// The stamps for one height of window; kept for a run's other pictures.
pub struct Stamps {
    height: usize,
    s: f64,
    digits: Vec<Stamp>,
    label: Vec<Stamp>,
    advance: [f64; 10],
    cap: f64,
}
impl Stamps {
    pub fn new(font: &Font, height: usize) -> Option<Stamps> {
        let s = SIZE * height as f64 / UNITS / font.point();
        let cap = font.top('0')?;
        let (mut digits, mut label) = (vec![], vec![]);
        for fy in 0..PHASES {
            for fx in 0..PHASES {
                let (fx, fy) = (fx as f64 / PHASES as f64, fy as f64 / PHASES as f64);
                for d in 0..10 {
                    digits.push(stamp(font, &d.to_string(), s, fx, fy, cap)?);
                }
                label.push(stamp(font, "UID:", s, fx, fy, cap)?);
            }
        }
        let mut advance = [0.0; 10];
        for (d, a) in advance.iter_mut().enumerate() {
            *a = font.width(&d.to_string())? * s;
        }
        Some(Stamps { height, s, digits, label, advance, cap })
    }
    pub fn fits(&self, height: usize) -> bool {
        self.height == height
    }

    /// The best number the picture shows, sure or not; None for a picture too small or not a game window's shape.
    pub fn read(&self, im: &Image) -> Option<Uid> {
        if im.height != self.height || im.height < LEAST_HEIGHT || im.width < im.height {
            return None;
        }
        let u = im.height as f64 / UNITS;
        // the corner, as its darkest channel: white text stands out most there
        let (left, top) = (im.width as i64 - (620.0 * u) as i64, im.height as i64 - (64.0 * u) as i64);
        let corner = im.crop_i(left, top, im.width as i64, im.height as i64).convert(Mode::Rgb);
        let page = Image::from_raw(Mode::L, corner.width, corner.height, corner.data.chunks_exact(3).map(|p| p[0].min(p[1]).min(p[2])).collect());
        let end = im.width as f64 - RIGHT * u - left as f64;
        let y = im.height as f64 - MIDDLE * u - self.cap * self.s / 2.0 - top as f64;
        // half-pixel steps, then quarters around the best
        let mut best: Option<(f64, f64, f64)> = None;
        let mut look = |dx: f64, dy: f64| {
            let total = self.path(&page, end + dx, y + dy).0;
            if best.is_none_or(|b| total > b.0) {
                best = Some((total, dx, dy));
            }
        };
        for dy in -3..=3 {
            for dx in -4..=4 {
                look(f64::from(dx) / 2.0, f64::from(dy) / 2.0);
            }
        }
        let (_, cx, cy) = best?;
        let mut look = |dx: f64, dy: f64| {
            let total = self.path(&page, end + dx, y + dy).0;
            if best.is_none_or(|b| total > b.0) {
                best = Some((total, dx, dy));
            }
        };
        for (dx, dy) in [(-0.25, 0.0), (0.25, 0.0), (0.0, -0.25), (0.0, 0.25), (-0.25, -0.25), (0.25, -0.25), (-0.25, 0.25), (0.25, 0.25)] {
            look(cx + dx, cy + dy);
        }
        let (_, dx, dy) = best?;
        let (_, digits, score, margin, start) = self.path(&page, end + dx, y + dy);
        Some(Uid { digits, score, margin, label: self.label(&page, start, y + dy) })
    }

    fn place(&self, x: f64, y: f64) -> (usize, i64, i64) {
        let q = |v: f64| (v * PHASES as f64).round() as i64;
        let (x, y) = (q(x), q(y - ROWS));
        let p = PHASES as i64;
        ((y.rem_euclid(p) * p + x.rem_euclid(p)) as usize, x.div_euclid(p), y.div_euclid(p))
    }
    fn label(&self, page: &Image, start: f64, y: f64) -> f64 {
        let w = self.label[0].w as f64;
        // the gap between the label and the number, a space or two
        (0..=(14.0 * self.s * PHASES as f64) as i64).map(|gap| {
            let (phase, x, y) = self.place(start - w - (6.0 * self.s) - gap as f64 / PHASES as f64, y);
            fit(page, &self.label[phase], x, y)
        }).fold(-1.0, f64::max)
    }
    /// The number that fits best when it ends at `end`: how well in all, its digits, the worst digit, the lead over the
    /// next number, and where it starts. A 1 is narrower than the rest, so where a digit stands follows from those after it.
    fn path(&self, page: &Image, end: f64, y: f64) -> (f64, String, f64, f64, f64) {
        let wide = self.advance[0];
        let narrow = self.advance[1];
        let at = |i: usize, ones: usize| end - (i - ones) as f64 * wide - ones as f64 * narrow;
        // fits[i][ones after it][digit], i from the last digit
        let mut fits = [[[-1.0f64; 10]; DIGITS + 1]; DIGITS];
        for (i, row) in fits.iter_mut().enumerate() {
            for (ones, cell) in row.iter_mut().enumerate().take(i + 1) {
                for (d, f) in cell.iter_mut().enumerate() {
                    let (phase, x, y) = self.place(at(i, ones) - self.advance[d], y);
                    *f = fit(page, &self.digits[phase * 10 + d], x, y);
                }
            }
        }
        let none = f64::NEG_INFINITY;
        let mut after = [[none; DIGITS + 1]; DIGITS + 1];
        after[0][0] = 0.0;
        for i in 0..DIGITS {
            for ones in 0..=i {
                for d in 0..10 {
                    let to = ones + usize::from(d == 1);
                    after[i + 1][to] = after[i + 1][to].max(after[i][ones] + fits[i][ones][d]);
                }
            }
        }
        let mut before = [[none; DIGITS + 1]; DIGITS + 1];
        before[DIGITS] = [0.0; DIGITS + 1];
        for i in (0..DIGITS).rev() {
            for ones in 0..=i {
                for d in 0..10 {
                    before[i][ones] = before[i][ones].max(fits[i][ones][d] + before[i + 1][ones + usize::from(d == 1)]);
                }
            }
        }
        let total = before[0][0];
        let (mut digits, mut worst, mut margin, mut ones) = (vec![], 1.0f64, 2.0f64, 0);
        for i in 0..DIGITS {
            let through = |ones: usize, d: usize| after[i][ones] + fits[i][ones][d] + before[i + 1][ones + usize::from(d == 1)];
            let d = (0..10).max_by(|a, b| through(ones, *a).total_cmp(&through(ones, *b))).unwrap_or(0);
            let other = (0..=i).flat_map(|o| (0..10).filter(move |x| *x != d).map(move |x| (o, x))).map(|(o, x)| through(o, x)).fold(none, f64::max);
            worst = worst.min(fits[i][ones][d]);
            margin = margin.min(total - other);
            digits.push(char::from(b'0' + d as u8));
            ones += usize::from(d == 1);
        }
        (total, digits.iter().rev().collect(), worst, margin, at(DIGITS, ones))
    }
}
