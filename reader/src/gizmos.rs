//! The Gizmo screen of a Holo-Battle Sim run (the list seen after a win, one picture per scroll): which gizmos a picture
//! lists, top to bottom, and the count beside each style on the left. The names are a known few hundred (every gizmo, in
//! every language the font has, and a Core's name at each of its levels), so a line isn't read letter by letter: each name
//! is drawn in the game's own font and the one that fits the line is the answer.

use alogs_pil::ops::{gaussian_blur, lighter};
use alogs_pil::{Filter, Image, Mode};
use std::collections::HashMap;

/// The game's font: a distance field of every letter.
pub struct Font {
    point: f64,
    ascent: f64,
    descent: f64,
    pad: f64,
    atlas_height: f64,
    /// [x, y, w, h, bearing x, bearing y, advance]
    glyphs: HashMap<u32, [f64; 7]>,
    atlas: Image,
}
impl Font {
    /// `metrics`: "point ascent descent padding atlas-height", then a line "code x y w h bx by advance" for each letter.
    pub fn new(metrics: &str, atlas: Image) -> Option<Font> {
        let mut lines = metrics.lines();
        let numbers = |line: &str| line.split_whitespace().map(|v| v.parse::<f64>().ok()).collect::<Option<Vec<f64>>>();
        let head = numbers(lines.next()?)?;
        let mut glyphs = HashMap::new();
        for line in lines {
            let v = numbers(line)?;
            glyphs.insert(*v.first()? as u32, v.get(1..8)?.try_into().ok()?);
        }
        let [point, ascent, descent, pad, atlas_height] = head.try_into().ok()?;
        Some(Font { point, ascent, descent, pad, atlas_height, glyphs, atlas: atlas.convert(Mode::L) })
    }
    /// The text at `px`, its ink light on black, cut to its ink. None when the font lacks a letter.
    pub fn draw(&self, text: &str, px: f64) -> Option<Image> {
        let s = px / self.point;
        let edge = 10.0 * s;
        let width: f64 = text.chars().map(|c| self.glyphs.get(&(c as u32)).map(|g| g[6])).sum::<Option<f64>>()? * s;
        let mut field = Image::new(Mode::L, (width + 2.0 * edge + 4.0) as usize, ((self.ascent - self.descent) * s + 2.0 * edge + 4.0) as usize, &[0]);
        let (mut x, base) = (edge, edge + self.ascent * s);
        let round = |v: f64| v.round_ties_even() as i64;
        for c in text.chars() {
            let [gx, gy, gw, gh, bx, by, advance] = self.glyphs[&(c as u32)];
            if gw != 0.0 && gh != 0.0 {
                let letter = self.atlas.crop(gx - self.pad, self.atlas_height - (gy + gh) - self.pad, gx + gw + self.pad, self.atlas_height - gy + self.pad);
                let (w, h) = (round(letter.width as f64 * s).max(1), round(letter.height as f64 * s).max(1));
                let letter = letter.resize(w as usize, h as usize, Some(Filter::Bicubic));
                let (px0, py0) = (round(x + (bx - self.pad) * s), round(base - (by + self.pad) * s));
                let here = field.crop_i(px0, py0, px0 + w, py0 + h);
                field.paste(&lighter(&here, &letter), px0, py0);
            }
            x += advance * s;
        }
        // the distance field's edge (128) made the letter's, about a pixel soft
        let ink = field.point(|v| ((f64::from(v) - 128.0) * 5.0 + 128.0).clamp(0.0, 255.0));
        let (x0, y0, x1, y1) = ink.point(|v| if v > 90 { 255.0 } else { 0.0 }).getbbox()?;
        Some(ink.crop_i(x0 as i64, y0 as i64, x1 as i64, y1 as i64))
    }
    pub fn point(&self) -> f64 {
        self.point
    }
    /// How far the text runs, in the font's own size.
    pub fn width(&self, text: &str) -> Option<f64> {
        text.chars().map(|c| self.glyphs.get(&(c as u32)).map(|g| g[6])).sum()
    }
    /// How high a letter stands.
    pub fn top(&self, c: char) -> Option<f64> {
        self.glyphs.get(&(c as u32)).map(|g| g[5])
    }
    /// The distance field (0 to 1, 0.5 on a letter's edge) at a point of the text: x from its start, y up from its line.
    pub fn distance(&self, text: &str, x: f64, y: f64) -> f64 {
        let (mut start, mut best) = (0.0, 0.0f64);
        for c in text.chars() {
            let Some([gx, gy, gw, gh, bx, by, advance]) = self.glyphs.get(&(c as u32)).copied() else { continue };
            let (u, v) = (x - start - bx, by - y);
            if gw > 0.0 && u > -self.pad && v > -self.pad && u < gw + self.pad && v < gh + self.pad {
                let (ax, ay) = (gx + u - 0.5, self.atlas_height - gy - gh + v - 0.5);
                let at = |x: f64, y: f64| {
                    let inside = x >= 0.0 && y >= 0.0 && (x as usize) < self.atlas.width && (y as usize) < self.atlas.height;
                    if inside { f64::from(self.atlas.data[y as usize * self.atlas.width + x as usize]) / 255.0 } else { 0.0 }
                };
                let (x0, y0) = (ax.floor(), ay.floor());
                let (fx, fy) = (ax - x0, ay - y0);
                let row = |y: f64| at(x0, y) * (1.0 - fx) + at(x0 + 1.0, y) * fx;
                best = best.max(row(y0) * (1.0 - fy) + row(y0 + 1.0) * fy);
            }
            start += advance;
        }
        best
    }
}

/// A name as a line of the list shows it.
struct Name {
    what: u32,
    /// The languages that spell it so, a bit each.
    languages: u32,
    ink: Vec<f32>,
    w: usize,
    h: usize,
}
#[derive(Default)]
pub struct Gizmos {
    names: Vec<Name>,
    /// The counts as the panel on the left shows them: light digits on a pill.
    numbers: Vec<Name>,
    /// The same on the Victory screen: dark digits on a light pill, drawn a little bigger.
    row_numbers: Vec<Name>,
    /// Each style's icon, as the shape it fills.
    styles: Vec<(u32, Image)>,
    /// The languages the run read so far can be in.
    languages: u32,
}

/// What one picture of the list shows.
#[derive(Debug, Default, PartialEq)]
pub struct View {
    /// Each line's gizmo, top to bottom: None for one no name fits (cut off at the list's edge, or a gizmo not known).
    pub rows: Vec<Option<(u32, f64, f64)>>,
    /// The counts on the left, in the styles' order, None where not sure.
    pub counts: Vec<Option<i64>>,
}

/// The size the list draws a name at, and the panel a count, on a screen 1920 wide.
const NAME_PX: f64 = 31.4;
const NUMBER_PX: f64 = 19.0;
/// ... and the Victory screen's row a count.
const ROW_NUMBER_PX: f64 = 22.0;
const STYLES: usize = 8;
/// A name is the answer when it fits this well and this much better than any other.
const SURE: (f64, f64) = (0.62, 0.10);
const NUMBER_SURE: (f64, f64) = (0.75, 0.03);
/// Empty room after a name, compared too.
const AFTER: usize = 8;
/// Letters further apart than this are no longer the name (the gap between words is about 15).
const WORD_GAP: usize = 24;

fn name(what: u32, languages: u32, image: &Image) -> Name {
    Name { what, languages, ink: image.data.iter().map(|v| f32::from(*v)).collect(), w: image.width, h: image.height }
}
/// The drawn name at the width its line has: the game spaces letters a touch differently than the font's own numbers say.
fn wide(drawn: &Name, w: usize) -> Name {
    if drawn.w == w {
        return Name { what: drawn.what, languages: drawn.languages, ink: drawn.ink.clone(), w, h: drawn.h };
    }
    let im = Image::from_raw(Mode::L, drawn.w, drawn.h, drawn.ink.iter().map(|v| *v as u8).collect());
    name(drawn.what, drawn.languages, &im.resize(w, drawn.h, Some(Filter::Bilinear)))
}
/// How a drawn name (and the empty room after it) fits at (x, y): normalized correlation.
fn fit(page: &Image, name: &Name, after: usize, x: i64, y: i64) -> f64 {
    let (w, h) = (name.w + after, name.h);
    if x < 0 || y < 0 || x as usize + w > page.width || y as usize + h > page.height {
        return -1.0;
    }
    let (mut a, mut b, mut aa, mut bb, mut ab) = (0f64, 0f64, 0f64, 0f64, 0f64);
    for j in 0..h {
        let line = &page.data[(y as usize + j) * page.width + x as usize..][..w];
        let ink = &name.ink[j * name.w..(j + 1) * name.w];
        let (mut la, mut lb, mut laa, mut lbb, mut lab) = (0f32, 0f32, 0f32, 0f32, 0f32);
        for (i, p) in line.iter().enumerate() {
            let p = f32::from(*p);
            let q = if i < name.w { ink[i] } else { 0.0 };
            la += p;
            lb += q;
            laa += p * p;
            lbb += q * q;
            lab += p * q;
        }
        a += f64::from(la);
        b += f64::from(lb);
        aa += f64::from(laa);
        bb += f64::from(lbb);
        ab += f64::from(lab);
    }
    let n = (w * h) as f64;
    let (a, b) = (a / n, b / n);
    (ab / n - a * b) / (((aa / n - a * a) * (bb / n - b * b)).max(0.0).sqrt() + 1e-6)
}

impl Gizmos {
    pub fn ready(&self) -> bool {
        !self.names.is_empty()
    }
    pub fn add_name(&mut self, font: &Font, what: u32, languages: u32, text: &str) -> bool {
        if self.numbers.is_empty() {
            self.numbers = (0..60).filter_map(|n| font.draw(&n.to_string(), NUMBER_PX).map(|ink| pad(&name(n, 0, &ink), 6, 5))).collect();
            self.row_numbers = (1..60).filter_map(|n| font.draw(&n.to_string(), ROW_NUMBER_PX).map(|ink| pad(&name(n, 0, &ink), 4, 3))).collect();
        }
        match font.draw(text, NAME_PX) {
            Some(ink) => self.names.push(name(what, languages, &ink)),
            None => return false,
        }
        true
    }

    pub fn add_style(&mut self, what: u32, icon: &Image) -> bool {
        let shape = icon.split().pop().and_then(|alpha| outline(&alpha));
        shape.map(|shape| self.styles.push((what, shape))).is_some()
    }

    /// The row of styles on a Victory screen, left to right: each one's style and count (None where not sure). Empty when a
    /// style isn't sure, or they aren't in the game's order: then it's no such row.
    pub fn row(&self, im: &Image) -> Vec<(u32, Option<i64>)> {
        let (w, h) = (im.width as f64, im.height as f64);
        let u = w.min(h * 16.0 / 9.0);
        let ox = (w - u) / 2.0;
        // the row sits in one of two places
        let places = [0.0, 0.0417].map(|low| {
            let mut row: Vec<(u32, Option<i64>)> = vec![];
            for i in 0..STYLES {
                let cx = 0.464 + 0.0588 * i as f64;
                let part = |half: f64, y0: f64, y1: f64| im.crop_i((ox + u * (cx - half)) as i64, (h * (y0 + low)) as i64, (ox + u * (cx + half)) as i64, (h * (y1 + low)) as i64).convert(Mode::Rgb);
                let Some(style) = self.style(&part(0.02, 0.512, 0.578)) else { break };
                if row.last().is_some_and(|last| style <= last.0) {
                    return vec![];
                }
                let pill = part(0.02, 0.570, 0.608).convert(Mode::L).resize(77, 41, Some(Filter::Bicubic)).point(|v| 255.0 - f64::from(v));
                let mut best: HashMap<u32, f64> = HashMap::new();
                for number in &self.row_numbers {
                    let middle = ((77 - number.w as i64) / 2, (41 - number.h as i64) / 2);
                    let near = (-4i64..=4).flat_map(|dx| (-8i64..=8).map(move |dy| (dx, dy))).map(|(dx, dy)| fit(&pill, number, 0, middle.0 + dx, middle.1 + dy)).fold(-1.0, f64::max);
                    best.insert(number.what, near);
                }
                row.push((style, sure(best, NUMBER_SURE).map(|f| i64::from(f.0))));
            }
            row
        });
        places.into_iter().max_by_key(Vec::len).unwrap_or_default()
    }
    fn style(&self, icon: &Image) -> Option<u32> {
        // how white the icon stands out depends on what shows through its disc
        [200u8, 222, 240].into_iter().filter_map(|white| self.style_from(icon, white)).reduce(|a, b| if b.0 > a.0 { b } else { a }).map(|found| found.1)
    }
    fn style_from(&self, icon: &Image, least: u8) -> Option<(f64, u32)> {
        let white: Vec<u8> = icon.data.chunks_exact(3).map(|p| {
            let (low, high) = (p[0].min(p[1]).min(p[2]), p[0].max(p[1]).max(p[2]));
            if low > least && high - low < 40 { 255 } else { 0 }
        }).collect();
        let shape = outline(&Image::from_raw(Mode::L, icon.width, icon.height, white))?;
        let filled = |m: &Image| m.data.iter().filter(|v| **v > 128).count();
        if filled(&shape) < 200 {
            return None;
        }
        let mut all: Vec<(f64, u32)> = self.styles.iter().map(|(what, art)| {
            let both = shape.data.iter().zip(&art.data).filter(|(a, b)| **a > 128 && **b > 128).count();
            let either = shape.data.iter().zip(&art.data).filter(|(a, b)| **a > 128 || **b > 128).count();
            (both as f64 / either.max(1) as f64, *what)
        }).collect();
        all.sort_by(|a, b| b.0.total_cmp(&a.0));
        let next = all.get(1).map_or(0.0, |x| x.0);
        all.first().filter(|x| x.0 >= 0.45 && x.0 - next >= 0.05).copied()
    }

    /// One picture of the list. `first`: of a new run (its language isn't known yet); `counts`: the panel on the left too.
    pub fn view(&mut self, im: &Image, first: bool, counts: bool) -> View {
        if first {
            self.languages = u32::MAX;
        }
        // the screen as if 1920 wide; the 16:9 part of a wider one
        let (w, h) = (im.width as f64, im.height as f64);
        let u = w.min(h * 16.0 / 9.0);
        let k = u / 1920.0;
        let ox = (w - u) / 2.0;
        let part = |x0: f64, y0: f64, x1: f64, y1: f64| {
            let c = im.crop_i((ox + x0 * k) as i64, (y0 * k) as i64, (ox + x1 * k) as i64, (y1 * k) as i64).convert(Mode::Rgb);
            if (k - 1.0).abs() < 0.001 { c } else { c.resize((x1 - x0) as usize, (y1 - y0) as usize, Some(Filter::Bicubic)) }
        };
        // light text; Season 1's screen had dark text on a light card, read as its negative
        let list = part(580.0, 100.0, 1400.0, 1030.0);
        let mut rows = self.rows(&list, 222);
        if rows.iter().all(Option::is_none) {
            rows = self.rows(&list.point(|v| 255.0 - f64::from(v)), 165);
        }
        View { rows, counts: if counts { self.counts(&part(140.0, 230.0, 340.0, 920.0)) } else { vec![] } }
    }

    /// The names in the list's part of the screen. A name is near white and brighter than what's around it; the text under
    /// it is greyer, and its numbers yellow.
    fn rows(&mut self, list: &Image, light: u8) -> Vec<Option<(u32, f64, f64)>> {
        let (w, h) = (list.width, list.height);
        let low: Vec<u8> = list.data.chunks_exact(3).map(|p| p[0].min(p[1]).min(p[2])).collect();
        let page = Image::from_raw(Mode::L, w, h, low);
        let around = gaussian_blur(&page, 6.0);
        let white: Vec<bool> = list.data.chunks_exact(3).enumerate()
            .map(|(i, p)| page.data[i] >= light && p[0].max(p[1]).max(p[2]) - page.data[i] <= 40 && i32::from(page.data[i]) - i32::from(around.data[i]) >= 16)
            .collect();
        // lines with ink where every name starts
        let mut bands: Vec<(usize, usize)> = vec![];
        for y in 0..h {
            if white[y * w..][..120.min(w)].iter().filter(|x| **x).count() < 2 {
                continue;
            }
            match bands.last_mut() {
                Some((_, end)) if y - *end <= 4 => *end = y,
                _ => bands.push((y, y)),
            }
        }
        bands.into_iter().filter(|(a, b)| (18..=44).contains(&(b - a))).filter_map(|(top, _)| {
            let top = top.saturating_sub(1);
            let ink = |x: usize| (top..(top + 34).min(h)).filter(|y| white[y * w + x]).count() >= 2;
            // the name runs until a gap wider than any between words; its rarity's pill comes after that
            let left = (0..60).find(|x| ink(*x))?;
            let mut right = left;
            for x in left..w {
                if ink(x) {
                    right = x;
                } else if x - right > WORD_GAP {
                    break;
                }
            }
            let width = right - left + 1;
            let mut best: HashMap<u32, f64> = HashMap::new();
            for name in self.names.iter().filter(|n| n.languages & self.languages != 0 && ((n.w as f64 / width as f64 - 1.0).abs() < 0.045 || n.w.abs_diff(width) <= 4)) {
                let drawn = wide(name, width);
                let near = (-4i64..=4).flat_map(|dy| (-1i64..=1).map(move |dx| (dx, dy)))
                    .map(|(dx, dy)| fit(&page, &drawn, AFTER, left as i64 + dx, top as i64 + dy)).fold(-1.0, f64::max);
                let held = best.entry(name.what).or_insert(-1.0);
                *held = held.max(near);
            }
            let found = sure(best, SURE);
            // the whole list is in one language: once a line is read, only the languages with that name are left
            if let Some((what, ..)) = found {
                let spelled = self.names.iter().filter(|n| n.what == what && n.w.abs_diff(width) <= 9).fold(0, |all, n| all | n.languages);
                if spelled & self.languages != 0 {
                    self.languages &= spelled;
                }
            }
            Some(found)
        }).collect()
    }

    /// The eight counts: one line every 84, its pill somewhere right of the style's name (whose length is the language's).
    fn counts(&self, panel: &Image) -> Vec<Option<i64>> {
        let light = panel.convert(Mode::L);
        // 22 higher without a controller (its button marks sit over the panel)
        let sure_of = |all: &[Option<i64>]| all.iter().flatten().count();
        let [with, without] = [50, 28].map(|first| self.counts_from(&light, first));
        if sure_of(&without) > sure_of(&with) { without } else { with }
    }
    fn counts_from(&self, light: &Image, first: i64) -> Vec<Option<i64>> {
        (0..STYLES).map(|i| {
            let middle = first + 84 * i as i64;
            let mut best: HashMap<u32, f64> = HashMap::new();
            for number in &self.numbers {
                let at = |x: i64, dy: i64| fit(light, number, 0, x, middle - number.h as i64 / 2 + dy);
                let end = light.width as i64 - number.w as i64;
                let rough = (20..end).step_by(2).flat_map(|x| [-3i64, 0, 3].map(|dy| (at(x, dy), x))).fold((-1.0, 0), |a, b| if b.0 > a.0 { b } else { a });
                if rough.0 > 0.4 {
                    let near = (rough.1 - 2..=rough.1 + 2).flat_map(|x| (-4i64..=4).map(move |dy| (x, dy))).map(|(x, dy)| at(x, dy)).fold(rough.0, f64::max);
                    best.insert(number.what, near);
                }
            }
            sure(best, NUMBER_SURE).map(|f| i64::from(f.0))
        }).collect()
    }
}
/// The drawn number with the pill's empty room around it.
fn pad(name: &Name, x: usize, y: usize) -> Name {
    let (w, h) = (name.w + 2 * x, name.h + 2 * y);
    let mut ink = vec![0.0; w * h];
    for j in 0..name.h {
        ink[(j + y) * w + x..][..name.w].copy_from_slice(&name.ink[j * name.w..][..name.w]);
    }
    Name { what: name.what, languages: name.languages, ink, w, h }
}
fn sure(best: HashMap<u32, f64>, (score, margin): (f64, f64)) -> Option<(u32, f64, f64)> {
    let mut all: Vec<(u32, f64)> = best.into_iter().collect();
    all.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
    let (what, s) = *all.first()?;
    let lead = s - all.get(1).map_or(-1.0, |x| x.1);
    (s >= score && lead >= margin).then_some((what, s, lead))
}
/// A shape cut to what it fills, 48 x 48.
fn outline(m: &Image) -> Option<Image> {
    let solid = |m: &Image| m.point(|v| if v > 128 { 255.0 } else { 0.0 });
    let m = solid(m);
    let (x0, y0, x1, y1) = m.getbbox()?;
    Some(solid(&m.crop_i(x0 as i64, y0 as i64, x1 as i64, y1 as i64).resize(48, 48, None)))
}
