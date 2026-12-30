//! The site's picture reader: which Aniimo a picture shows, matched against the game's own art. Compiled to
//! WebAssembly and run by the site's worker (src/picture-reader.js; docs/picture-reader.md). The same matching aLogs does
//! (crates/alogs-reader, icons.rs), on the pictures a run was sent with.

pub mod ending;
pub mod gizmos;
pub mod uid;

use alogs_pil::ops::darker;
use alogs_pil::{Filter, Image, Mode};
use std::collections::HashMap;

/// An art: the caller's number for what it shows (several arts can show one), and its picture.
struct Art {
    what: u32,
    image: Image,
}

/// What a place in a picture shows: the art's `what`, how well it fits (-1..1) and how far ahead of the next `what`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Found {
    pub what: u32,
    pub score: f64,
    pub margin: f64,
}

#[derive(Default)]
pub struct Reader {
    heads: Vec<Art>,
    alphas: Vec<Art>,
    atlas: Option<Image>,
    font: Option<gizmos::Font>,
    gizmos: gizmos::Gizmos,
    stamps: Option<uid::Stamps>,
    /// Each head as it shows at its usual size and place: every card is compared with all of them first.
    usual: Vec<Option<Cut>>,
}

/// Right reads score well over these and wrong ones well under (docs/picture-reader.md has the measurements).
pub const MAIN_SURE: (f64, f64) = (0.85, 0.10);
pub const ALPHA_SURE: (f64, f64) = (0.70, 0.20);

fn decode(bytes: &[u8]) -> Option<(usize, usize, image::DynamicImage)> {
    // a picture far bigger than a 4K screen is none of ours
    let size = image::ImageReader::new(std::io::Cursor::new(bytes)).with_guessed_format().ok()?.into_dimensions().ok()?;
    if size.0 == 0 || size.1 == 0 || size.0 as u64 * size.1 as u64 > 12_000_000 {
        return None;
    }
    let im = image::load_from_memory(bytes).ok()?;
    Some((im.width() as usize, im.height() as usize, im))
}
/// A picture a run was sent with (JPEG, PNG or WebP).
pub fn picture(bytes: &[u8]) -> Option<Image> {
    let (w, h, im) = decode(bytes)?;
    Some(Image::from_raw(Mode::Rgb, w, h, im.into_rgb8().into_raw()))
}
fn art(bytes: &[u8]) -> Option<Image> {
    let (w, h, im) = decode(bytes)?;
    Some(Image::from_raw(Mode::Rgba, w, h, im.into_rgba8().into_raw()))
}
fn alpha(im: &Image) -> Image {
    im.split().pop().unwrap()
}
fn solid(im: &Image) -> Image {
    im.point(|v| if v > 200 { 255.0 } else { 0.0 })
}

/// Pixels to compare with: the three channels and whether each pixel counts.
struct Cut {
    rgb: Vec<[u8; 3]>,
    on: Vec<bool>,
    count: usize,
}
impl Cut {
    fn of(part: &Image, mask: &Image) -> Cut {
        let on: Vec<bool> = (0..mask.width * mask.height).map(|i| mask.px(i % mask.width, i / mask.width)[0] > 0).collect();
        Cut { rgb: pixels(part), count: on.iter().filter(|x| **x).count(), on }
    }
}
fn pixels(im: &Image) -> Vec<[u8; 3]> {
    (0..im.width * im.height).map(|i| { let p = im.px(i % im.width, i / im.width); [p[0], p[1], p[2]] }).collect()
}
/// Sums over the compared pixels, a channel at a time: a, b, a*a, b*b, a*b.
fn sums(a: &[[u8; 3]], b: &Cut) -> [[f64; 5]; 3] {
    let mut s = [[0u64; 5]; 3];
    for ((x, y), on) in a.iter().zip(&b.rgb).zip(&b.on) {
        if !on {
            continue;
        }
        for k in 0..3 {
            let (p, q) = (x[k] as u64, y[k] as u64);
            s[k][0] += p;
            s[k][1] += q;
            s[k][2] += p * p;
            s[k][3] += q * q;
            s[k][4] += p * q;
        }
    }
    s.map(|c| c.map(|v| v as f64))
}
fn correlation(s: [f64; 5], n: f64) -> f64 {
    let (ma, mb) = (s[0] / n, s[1] / n);
    (s[4] / n - ma * mb) / (((s[2] / n - ma * ma) * (s[3] / n - mb * mb)).max(0.0).sqrt() + 1e-6)
}
/// How well the pixels fit (-1..1), the three channels together: their colours against each other count.
fn fit_together(a: &[[u8; 3]], b: &Cut) -> f64 {
    if b.count == 0 {
        return -1.0;
    }
    let s = sums(a, b);
    correlation(std::array::from_fn(|i| s[0][i] + s[1][i] + s[2][i]), 3.0 * b.count as f64)
}
/// The same, each channel on its own, averaged.
fn fit_apart(a: &[[u8; 3]], b: &Cut) -> f64 {
    if b.count == 0 {
        return -1.0;
    }
    sums(a, b).into_iter().map(|s| correlation(s, b.count as f64)).sum::<f64>() / 3.0
}
/// The best of each `what`, then the winner and its lead.
fn winner(scores: impl IntoIterator<Item = (u32, f64)>) -> Option<Found> {
    let mut best: HashMap<u32, f64> = HashMap::new();
    for (what, score) in scores {
        let held = best.entry(what).or_insert(-2.0);
        *held = held.max(score);
    }
    let mut all: Vec<(u32, f64)> = best.into_iter().collect();
    all.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
    let (what, score) = *all.first()?;
    Some(Found { what, score, margin: score - all.get(1).map_or(-1.0, |x| x.1) })
}

/// Where a whole head lies over the part that's compared (n x h small pixels).
struct Place {
    n: i64,
    h: i64,
    side: f64,
    x: f64,
    y: f64,
}
impl Place {
    fn sized(&self, head: &Image, scale: f64) -> Image {
        let side = (self.side * scale) as usize;
        head.resize(side, side, Some(Filter::Bilinear))
    }
    /// The head's part under the compared place, (dx, dy) off; None when it doesn't cover it, or is mostly see-through.
    fn cut(&self, sized: &Image, dx: i64, dy: i64) -> Option<Cut> {
        let side = sized.width as i64;
        let grow = (self.side - side as f64) / 2.0;
        let (x, y) = ((self.x + grow).round_ties_even() as i64 + dx, (self.y + grow).round_ties_even() as i64 + dy);
        if x > 0 || y > 0 || x + side < self.n || y + side < self.h {
            return None;
        }
        let part = sized.crop_i(-x, -y, -x + self.n, -y + self.h);
        let cut = Cut::of(&part, &solid(&alpha(&part)));
        (cut.count as f64 >= 0.3 * (self.n * self.h) as f64).then_some(cut)
    }
}

impl Reader {
    /// One of the game's head portraits (a square picture).
    pub fn add_head(&mut self, what: u32, bytes: &[u8]) -> bool {
        let Some(image) = art(bytes) else { return false };
        self.usual.clear();
        self.heads.push(Art { what, image });
        true
    }
    /// An Alpha Transformation's art: its head end, as the Victory screen's round frame shows it.
    pub fn add_alpha(&mut self, what: u32, bytes: &[u8]) -> bool {
        let Some(image) = art(bytes) else { return false };
        let side = image.width.min(image.height) as i64;
        let image = image.crop_i(0, 0, image.width as i64, side).thumbnail_filter(128, 128, Filter::Lanczos);
        self.alphas.push(Art { what, image });
        true
    }

    /// The Aniimo on each of `cards` Battle Data cards, left to right: each player's main. `im` is the whole screen.
    pub fn mains(&mut self, im: &Image, cards: usize) -> Vec<Option<Found>> {
        (0..cards).map(|i| self.main(im, i as f64 - (cards as f64 - 1.0) / 2.0)).collect()
    }

    // The portrait is the head art 196 wide (of 1920) in a hexagon; what's compared leaves out the seat badge on its left
    // and the name under it. With a controller the cards sit 20 higher.
    fn main(&mut self, im: &Image, from_middle: f64) -> Option<Found> {
        const N: i64 = 48;
        const H: i64 = 53;
        let (w, h) = (im.width as f64, im.height as f64);
        let u = w.min(h * 16.0 / 9.0);
        let k = u / 1920.0;
        let (ox, oy) = ((w - u) / 2.0, (h - u * 9.0 / 16.0) / 2.0);
        let cx = ox + (960.0 + 372.8 * from_middle) * k;
        // the whole portrait's side and corner, in the small picture's pixels
        let s = N as f64 / 76.0;
        let place = Place { n: N, h: H, side: 196.0 * s, x: (22.0 - 98.0) * s, y: (44.0 - 98.0) * s };
        let mut scores = vec![];
        for cy in [497.0, 477.0] {
            let cy = oy + cy * k;
            let at = |v: f64| v as i64;
            let crop = im.crop_i(at(cx - 22.0 * k), at(cy - 44.0 * k), at(cx + 54.0 * k), at(cy + 40.0 * k));
            let crop = crop.convert(Mode::Rgb).resize(N as usize, H as usize, Some(Filter::Bilinear));
            let crop = pixels(&crop);
            if self.usual.is_empty() {
                self.usual = self.heads.iter().map(|a| place.cut(&place.sized(&a.image, 1.0), 0, 0)).collect();
            }
            let mut first: Vec<(usize, f64)> =
                self.usual.iter().enumerate().map(|(i, cut)| (i, cut.as_ref().map_or(-1.0, |c| fit_together(&crop, c)))).collect();
            first.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
            // the 12 that fit best as they are, then each a little bigger or smaller and a pixel or two off
            for (i, start) in first.into_iter().take(12) {
                let mut best = start;
                for scale in [0.95, 1.0, 1.05] {
                    let sized = place.sized(&self.heads[i].image, scale);
                    for dx in -2..=2 {
                        for dy in -2..=2 {
                            best = best.max(place.cut(&sized, dx, dy).map_or(-1.0, |c| fit_together(&crop, &c)));
                        }
                    }
                }
                scores.push((self.heads[i].what, best));
            }
        }
        winner(scores)
    }

    /// The Alpha Transformation on a Holo-Battle Sim Victory screen; `im` is the whole screen. The frame cuts a circle out
    /// of the art; only the art's own pixels are compared. The row sits in one of two places.
    pub fn alpha(&self, im: &Image) -> Option<Found> {
        const N: i64 = 80;
        let (w, h) = (im.width as f64, im.height as f64);
        let u = w.min(h * 16.0 / 9.0);
        let ox = (w - u) / 2.0;
        let mut disc = Image::new(Mode::L, N as usize, N as usize, &[0]);
        alogs_pil::draw::ellipse(&mut disc, (5.0, 5.0, 75.0, 75.0), Some(&[255]), None, 1);
        let disc_size = disc.histogram(None)[255] as f64;
        let place = |low: f64| {
            let (x, y, r) = (ox + u * 0.4715, h * (0.41 + low), u * 0.0325);
            let crop = im.crop_i((x - r) as i64, (y - r) as i64, (x + r) as i64, (y + r) as i64);
            let crop = crop.convert(Mode::Rgb).resize(N as usize, N as usize, Some(Filter::Bilinear));
            let crop = pixels(&crop);
            let mut scores = vec![];
            for a in &self.alphas {
                // the art as the site keeps it has its empty edges trimmed, so where it lies is searched: coarsely over
                // every size and place, then closely around the best
                let look = |sides: &[i64], xs: &[i64], ys: &[i64]| {
                    let mut best = (-1.0, 98i64, 0i64, -17i64);
                    for &side in sides {
                        let g = a.image.resize(side as usize, (side as usize * a.image.height / a.image.width.max(1)).max(1), Some(Filter::Bilinear));
                        let (rgb, mask) = (g.convert(Mode::Rgb), solid(&alpha(&g)));
                        for &dx in xs {
                            for &dy in ys {
                                let (x, y) = ((N - side) / 2 + dx, dy);
                                let mut full = Image::new(Mode::Rgb, N as usize, N as usize, &[0, 0, 0]);
                                let mut shown = Image::new(Mode::L, N as usize, N as usize, &[0]);
                                full.paste(&rgb, x, y);
                                shown.paste(&mask, x, y);
                                let cut = Cut::of(&full, &darker(&shown, &disc));
                                if (cut.count as f64) < 0.35 * disc_size {
                                    continue;
                                }
                                let score = fit_apart(&crop, &cut);
                                if score > best.0 {
                                    best = (score, side, dx, dy);
                                }
                            }
                        }
                    }
                    best
                };
                let best = look(&[82, 90, 98, 106], &[-8, -4, 0, 4, 8], &[-32, -27, -22, -17, -12, -7, -2, 3, 8]);
                let (_, side, dx, dy) = best;
                let near = look(&[side - 4, side - 2, side, side + 2, side + 4], &[dx - 2, dx, dx + 2], &[dy - 3, dy - 1, dy + 1, dy + 3]);
                scores.push((a.what, best.0.max(near.0)));
            }
            winner(scores)
        };
        [0.0, 0.0417].into_iter().filter_map(place).reduce(|a, b| if b.score > a.score { b } else { a })
    }
}

// ---- what the worker calls: one reader, one buffer
static mut READER: Option<Reader> = None;
static mut INPUT: Vec<u8> = Vec::new();
static mut OUTPUT: [f64; 64] = [0.0; 64];

#[allow(static_mut_refs)]
fn reader() -> &'static mut Reader {
    // SAFETY: WebAssembly in a worker runs on one thread, and no call starts inside another
    unsafe { READER.get_or_insert_with(Reader::default) }
}
#[allow(static_mut_refs)]
fn input() -> &'static mut Vec<u8> {
    // SAFETY: as above
    unsafe { &mut INPUT }
}
/// Room for `len` bytes of input; the worker writes them there before the next call.
#[unsafe(no_mangle)]
pub extern "C" fn input_room(len: usize) -> *mut u8 {
    let input = input();
    input.clear();
    input.resize(len, 0);
    input.as_mut_ptr()
}
/// The answers: for each card (or the alpha) what, score, margin; what is -1 when nothing is sure.
#[unsafe(no_mangle)]
#[allow(static_mut_refs)]
pub extern "C" fn output() -> *const f64 {
    // SAFETY: as above
    unsafe { OUTPUT.as_ptr() }
}
fn answer(found: &[Option<Found>], sure: (f64, f64)) -> i32 {
    #[allow(static_mut_refs)]
    // SAFETY: as above
    let out = unsafe { &mut OUTPUT };
    for (i, f) in found.iter().enumerate().take(5) {
        let f = f.unwrap_or(Found { what: 0, score: -1.0, margin: 0.0 });
        out[i * 3] = if f.score >= sure.0 && f.margin >= sure.1 { f.what as f64 } else { -1.0 };
        out[i * 3 + 1] = f.score;
        out[i * 3 + 2] = f.margin;
    }
    found.len() as i32
}
/// The input as an art: kind 0 a head, 1 an alpha, 2 the font's letters (then `set_font`), 3 a gizmo
/// style's icon. 1 when it was read.
#[unsafe(no_mangle)]
pub extern "C" fn add_art(kind: i32, what: u32) -> i32 {
    let ok = match kind {
        0 => reader().add_head(what, input()),
        1 => reader().add_alpha(what, input()),
        3 => art(input()).is_some_and(|icon| reader().gizmos.add_style(what, &icon)),
        _ => {
            reader().atlas = art(input());
            reader().atlas.is_some()
        }
    };
    ok as i32
}
/// The input as a Battle Data screen with `cards` cards. How many answers, -1 when it isn't a picture.
#[unsafe(no_mangle)]
pub extern "C" fn read_mains(cards: i32) -> i32 {
    let Some(im) = picture(input()) else { return -1 };
    answer(&reader().mains(&im, cards.clamp(0, 4) as usize), MAIN_SURE)
}
/// The input as a Victory screen.
#[unsafe(no_mangle)]
pub extern "C" fn read_alpha() -> i32 {
    let Some(im) = picture(input()) else { return -1 };
    answer(&[reader().alpha(&im)], ALPHA_SURE)
}
/// The input as a Holo-Battle Sim end screen: 1 a won run's, 2 a lost run's, 0 not sure (or another screen), -1 when it isn't
/// a picture. What was measured is in the output (ending::Ending).
#[unsafe(no_mangle)]
pub extern "C" fn read_ending() -> i32 {
    let Some(im) = picture(input()) else { return -1 };
    let end = ending::Ending::read(&im);
    #[allow(static_mut_refs)]
    // SAFETY: as above
    let out = unsafe { &mut OUTPUT };
    (out[0], out[1]) = end.map_or((0.0, 0.0), |end| (end.stripe, end.gold));
    end.and_then(|end| end.won()).map_or(0, |won| if won { 1 } else { 2 })
}
/// The input as the font's numbers (gizmos::Font::new), for the letters given before.
#[unsafe(no_mangle)]
pub extern "C" fn set_font() -> i32 {
    let reader = reader();
    let (Ok(metrics), Some(atlas)) = (std::str::from_utf8(input()), reader.atlas.take()) else { return 0 };
    reader.font = gizmos::Font::new(metrics, atlas);
    reader.font.is_some() as i32
}
/// The input as a gizmo's name in the languages given (a bit each). 1 when the font can draw it.
#[unsafe(no_mangle)]
pub extern "C" fn add_gizmo(what: u32, languages: u32) -> i32 {
    let reader = reader();
    let (Ok(name), Some(font)) = (std::str::from_utf8(input()), &reader.font) else { return 0 };
    reader.gizmos.add_name(font, what, languages, name) as i32
}
/// The input as a picture of play: 1 and the UID in the output (12 digits, a number), 0 when it shows none or any digit isn't
/// sure, -1 when it isn't a picture.
#[unsafe(no_mangle)]
pub extern "C" fn read_uid() -> i32 {
    let Some(im) = picture(input()) else { return -1 };
    let reader = reader();
    if !reader.stamps.as_ref().is_some_and(|s| s.fits(im.height)) {
        reader.stamps = reader.font.as_ref().and_then(|font| uid::Stamps::new(font, im.height));
    }
    let Some(found) = reader.stamps.as_ref().and_then(|s| s.read(&im)).filter(uid::Uid::sure) else { return 0 };
    let Ok(number) = found.digits.parse::<f64>() else { return 0 };
    #[allow(static_mut_refs)]
    // SAFETY: as above
    unsafe {
        OUTPUT[0] = number;
    }
    1
}
/// The input as a Victory screen: its row of styles. How many; each its style and count (-1: not sure) in the output.
#[unsafe(no_mangle)]
pub extern "C" fn read_row() -> i32 {
    let Some(im) = picture(input()) else { return -1 };
    let row = reader().gizmos.row(&im);
    #[allow(static_mut_refs)]
    // SAFETY: as above
    let out = unsafe { &mut OUTPUT };
    for (i, (style, count)) in row.iter().enumerate() {
        out[i * 2] = f64::from(*style);
        out[i * 2 + 1] = count.map_or(-1.0, |n| n as f64);
    }
    row.len() as i32
}
/// The input as one picture of a run's Gizmo list. How many lines were read: their gizmos from the output's start; with
/// `counts`, the styles' counts (-1: not sure) from its 40th. -1 when it isn't a picture.
#[unsafe(no_mangle)]
pub extern "C" fn read_gizmos(first: i32, counts: i32) -> i32 {
    let Some(im) = picture(input()) else { return -1 };
    let view = reader().gizmos.view(&im, first != 0, counts != 0);
    #[allow(static_mut_refs)]
    // SAFETY: as above
    let out = unsafe { &mut OUTPUT };
    let rows: Vec<u32> = view.rows.iter().flatten().map(|row| row.0).take(40).collect();
    for (i, what) in rows.iter().enumerate() {
        out[i] = f64::from(*what);
    }
    for i in 0..8 {
        out[40 + i] = view.counts.get(i).copied().flatten().map_or(-1.0, |n| n as f64);
    }
    rows.len() as i32
}
