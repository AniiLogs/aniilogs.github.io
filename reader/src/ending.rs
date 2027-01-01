//! How a Holo-Battle Sim run ended, off its end screen. The game draws one screen with two looks: a won run's title and the bar
//! behind "MVP" are golden, a lost run's are white and blue-grey. That is the same in every language, so no text is read.

use alogs_pil::Image;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ending {
    /// How much of the panel's white stripe is white (0..1): only the end screen has it there.
    pub stripe: f64,
    /// How golden the bar is: red and green over blue, on average.
    pub gold: f64,
    /// How much of the letters' box is bright: "MVP" stands on the bar, so the bar is there and nothing covers it.
    pub letters: f64,
    /// How golden the title is, with the glow around it.
    pub title: f64,
}
/// Shares of the window's 16:9 part (docs/picture-reader.md has the measurements).
const STRIPE: [f64; 4] = [0.1240, 0.30, 0.1290, 0.78];
const BAR: [f64; 4] = [0.34, 0.27, 0.41, 0.30];
const LETTERS: [f64; 4] = [0.3335, 0.2563, 0.3985, 0.2919];
const TITLE: [f64; 4] = [0.47, 0.14, 0.535, 0.20];
pub const STRIPE_SURE: f64 = 0.9;
pub const WON: f64 = 45.0;
/// (a picture without colors, through a filter, has 0: not sure)
pub const LOST: f64 = -5.0;
pub const LETTERS_SURE: f64 = 0.12;
pub const TITLE_LOST: f64 = 10.0;
/// A window narrower than this shows the stripe too thin.
const LEAST_WIDTH: f64 = 900.0;

impl Ending {
    /// None for a picture too small to tell.
    pub fn read(im: &Image) -> Option<Ending> {
        let (w, h) = (im.width as f64, im.height as f64);
        // the end screen hangs in the middle of the window, in its 16:9 part
        let u = w.min(h * 16.0 / 9.0);
        if u < LEAST_WIDTH {
            return None;
        }
        let (tall, top) = (u * 9.0 / 16.0, (h - u * 9.0 / 16.0) / 2.0);
        let x = |share: f64| ((w / 2.0 + (share - 0.5) * u).round().max(0.0) as usize).min(im.width);
        let y = |share: f64| ((top + share * tall).round().max(0.0) as usize).min(im.height);
        let mean = |[x0, y0, x1, y1]: [f64; 4], of: fn(&[u8]) -> f64| {
            let (mut sum, mut count) = (0.0, 0usize);
            for py in y(y0)..y(y1) {
                for px in x(x0)..x(x1) {
                    sum += of(im.px(px, py));
                    count += 1;
                }
            }
            sum / count.max(1) as f64
        };
        let gold = |p: &[u8]| (f64::from(p[0]) + f64::from(p[1])) / 2.0 - f64::from(p[2]);
        Some(Ending {
            stripe: mean(STRIPE, |p| f64::from(p[..3].iter().all(|v| *v > 225))),
            gold: mean(BAR, gold),
            letters: mean(LETTERS, |p| f64::from(p[..3].iter().all(|v| *v > 215))),
            title: mean(TITLE, gold),
        })
    }
    /// Won or lost; None when it isn't sure, or isn't an end screen.
    pub fn won(&self) -> Option<bool> {
        if self.stripe < STRIPE_SURE {
            return None;
        }
        if self.gold >= WON {
            return Some(true);
        }
        // a win looks grey there too while its bar isn't drawn yet, or with something over it: a loss needs the letters on the bar
        // and a title without gold as well
        (self.gold <= LOST && self.letters >= LETTERS_SURE && self.title < TITLE_LOST).then_some(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use alogs_pil::Mode;

    const GOLD: [u8; 3] = [232, 190, 122];
    const BLUE: [u8; 3] = [98, 108, 122];

    /// An end screen as the game hangs it in its window: a dark room, the white panel, the bar with "MVP" on it, the title.
    fn screen(w: usize, h: usize, panel: [u8; 3], bar: [u8; 3]) -> Image {
        drawn(w, h, panel, bar, [250, 250, 245], if bar == GOLD { GOLD_TITLE } else { [235, 235, 240] })
    }
    const GOLD_TITLE: [u8; 3] = [250, 225, 150];
    fn drawn(w: usize, h: usize, panel: [u8; 3], bar: [u8; 3], letters: [u8; 3], title: [u8; 3]) -> Image {
        let (fw, fh) = (w as f64, h as f64);
        let u = fw.min(fh * 16.0 / 9.0);
        let tall = u * 9.0 / 16.0;
        let mut data = Vec::with_capacity(w * h * 3);
        for y in 0..h {
            for x in 0..w {
                let sx = (x as f64 + 0.5 - fw / 2.0) / u + 0.5;
                let sy = (y as f64 + 0.5 - (fh - tall) / 2.0) / tall;
                let color = if (0.12..0.133).contains(&sx) && (0.2..0.85).contains(&sy) { panel }
                    else if (0.34..0.37).contains(&sx) && (0.2563..0.27).contains(&sy) { letters }
                    else if (0.48..0.525).contains(&sx) && (0.15..0.18).contains(&sy) { title }
                    else if (0.32..0.45).contains(&sx) && (0.26..0.31).contains(&sy) { bar }
                    else { [40, 44, 70] };
                data.extend_from_slice(&color);
            }
        }
        Image::from_raw(Mode::Rgb, w, h, data)
    }
    fn won(im: &Image) -> Option<bool> {
        Ending::read(im).and_then(|end| end.won())
    }
    const WHITE_PANEL: [u8; 3] = [250, 250, 252];
    const WINDOWS: [(usize, usize); 7] = [(1280, 720), (1920, 1080), (1920, 810), (2560, 1080), (1280, 536), (1600, 1200), (1920, 1200)];

    #[test]
    fn a_golden_bar_is_a_win_and_a_blue_one_a_loss_in_every_window() {
        for (w, h) in WINDOWS {
            assert_eq!(won(&screen(w, h, WHITE_PANEL, GOLD)), Some(true), "{w} x {h}");
            assert_eq!(won(&screen(w, h, WHITE_PANEL, BLUE)), Some(false), "{w} x {h}");
        }
    }
    #[test]
    fn another_screen_says_nothing() {
        for (w, h) in WINDOWS {
            for bar in [GOLD, BLUE] {
                assert_eq!(won(&screen(w, h, [40, 44, 70], bar)), None, "{w} x {h}");
            }
        }
        // white all over, as between two screens
        assert_eq!(won(&screen(1920, 1080, WHITE_PANEL, WHITE_PANEL)), None);
    }
    #[test]
    fn a_bar_still_fading_in_is_not_sure() {
        let half: [u8; 3] = std::array::from_fn(|i| ((u16::from(GOLD[i]) + u16::from(BLUE[i])) / 2) as u8);
        assert_eq!(won(&screen(1920, 1080, WHITE_PANEL, half)), None);
        // and a panel still see-through
        assert_eq!(won(&screen(1920, 1080, [190, 190, 200], GOLD)), None);
    }
    #[test]
    fn a_win_whose_bar_is_not_there_yet_or_covered_is_no_loss() {
        let tile = [149, 149, 161];
        let letters = [250, 250, 245];
        for (what, letters, title) in [("no bar yet", tile, GOLD_TITLE), ("the letters first", letters, GOLD_TITLE), ("nothing yet", tile, [40, 44, 70])] {
            assert_eq!(won(&drawn(1280, 720, WHITE_PANEL, tile, letters, title)), None, "{what}");
        }
        // something grey over the bar and its letters
        assert_eq!(won(&drawn(1280, 720, WHITE_PANEL, [96, 98, 108], [96, 98, 108], [40, 44, 70])), None);
        // without colors, won or lost
        for grey in [200, 147] {
            assert_eq!(won(&drawn(1280, 720, WHITE_PANEL, [grey; 3], letters, [235; 3])), None, "{grey}");
        }
    }
    #[test]
    fn a_small_picture_says_nothing() {
        assert_eq!(Ending::read(&screen(800, 450, WHITE_PANEL, GOLD)), None);
    }
}
