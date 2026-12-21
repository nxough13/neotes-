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

#[derive(Clone, Copy, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Corner {
    TopLeft,
    TopRight,
    BottomLeft,
    #[default]
    BottomRight,
}

/// A `width` x `height` rect in a corner of `area`, `margin` away from its edges.
pub fn dock(area: Rect, corner: Corner, margin: i32, width: i32, height: i32) -> Rect {
    let left = matches!(corner, Corner::TopLeft | Corner::BottomLeft);
    let top = matches!(corner, Corner::TopLeft | Corner::TopRight);
    Rect {
        x: if left {
            area.x + margin
        } else {
            area.right() - margin - width
        },
        y: if top {
            area.y + margin
        } else {
            area.bottom() - margin - height
        },
        width,
        height,
    }
}

/// Resizes `rect`, keeping still whichever of its corners is nearest a corner of `area`.
pub fn resize(rect: Rect, area: Rect, width: i32, height: i32) -> Rect {
    let near_left = rect.x + rect.width / 2 < area.x + area.width / 2;
    let near_top = rect.y + rect.height / 2 < area.y + area.height / 2;
    Rect {
        x: if near_left {
            rect.x
        } else {
            rect.right() - width
        },
        y: if near_top {
            rect.y
        } else {
            rect.bottom() - height
        },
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
        let rect = dock(AREA, Corner::BottomRight, 12, 400, 560);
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
        let rect = resize(
            Rect {
                x: 1508,
                y: 460,
                width: 400,
                height: 560,
            },
            AREA,
            920,
            640,
        );
        assert_eq!((rect.right(), rect.bottom()), (1908, 1020));
    }

    #[test]
    fn growing_in_the_top_left_keeps_that_corner() {
        let start = Rect {
            x: 12,
            y: 12,
            width: 400,
            height: 560,
        };
        let rect = resize(start, AREA, 920, 640);
        assert_eq!((rect.x, rect.y), (12, 12));
    }

    #[test]
    fn docks_to_the_top_left() {
        let rect = dock(AREA, Corner::TopLeft, 12, 400, 560);
        assert_eq!((rect.x, rect.y), (12, 12));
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
