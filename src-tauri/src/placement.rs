//! Pure screen maths, kept apart from the window code so it can be tested.

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

impl Rect {
    pub fn right(&self) -> i32 {
        self.x + self.width
    }

    pub fn bottom(&self) -> i32 {
        self.y + self.height
    }

    pub fn contains(&self, x: i32, y: i32) -> bool {
        x >= self.x && x < self.right() && y >= self.y && y < self.bottom()
    }
}

/// Shrinks and shifts `rect` so all of it is inside `area`.
pub fn fit(rect: Rect, area: Rect) -> Rect {
    let width = rect.width.min(area.width);
    let height = rect.height.min(area.height);
    Rect {
        x: rect.x.clamp(area.x, area.right() - width),
        y: rect.y.clamp(area.y, area.bottom() - height),
        width,
        height,
    }
}

/// A `width` x `height` rect whose lower-right corner is at (`right`, `bottom`).
pub fn from_corner(right: i32, bottom: i32, width: i32, height: i32) -> Rect {
    Rect {
        x: right - width,
        y: bottom - height,
        width,
        height,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const AREA: Rect = Rect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1032,
    };

    #[test]
    fn docks_to_the_lower_right() {
        let rect = fit(
            from_corner(AREA.right() - 12, AREA.bottom() - 12, 400, 560),
            AREA,
        );
        assert_eq!(
            rect,
            Rect {
                x: 1508,
                y: 460,
                width: 400,
                height: 560
            }
        );
    }

    #[test]
    fn growing_keeps_the_corner_when_there_is_room() {
        let rect = fit(from_corner(1908, 1020, 920, 640), AREA);
        assert_eq!((rect.right(), rect.bottom()), (1908, 1020));
    }

    #[test]
    fn growing_near_the_left_edge_stays_on_screen() {
        let rect = fit(from_corner(400, 560, 920, 640), AREA);
        assert_eq!((rect.x, rect.y), (0, 0));
    }

    #[test]
    fn shrinks_to_a_small_screen() {
        let rect = fit(
            Rect {
                x: 50,
                y: 50,
                width: 3000,
                height: 2000,
            },
            AREA,
        );
        assert_eq!(rect, AREA);
    }

    #[test]
    fn works_on_a_monitor_left_of_the_main_one() {
        let area = Rect {
            x: -1280,
            y: 0,
            width: 1280,
            height: 1024,
        };
        let rect = fit(
            Rect {
                x: -1400,
                y: 900,
                width: 400,
                height: 560,
            },
            area,
        );
        assert_eq!((rect.x, rect.y), (-1280, 464));
    }
}
