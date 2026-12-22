import { expect, test } from "vitest";
import { placeNear } from "./place";

const view = { width: 400, height: 560 };
const menu = { width: 224, height: 120 };

test("a pop-up goes below, or above when there is no room below", () => {
  expect(
    placeNear({ left: 40, top: 100, bottom: 120 }, menu, view),
  ).toMatchObject({ left: 40, top: 126, above: false });
  expect(
    placeNear({ left: 40, top: 500, bottom: 520 }, menu, view),
  ).toMatchObject({ top: 374, above: true });
});

test("a pop-up stays inside the left and right edges", () => {
  expect(placeNear({ left: 300, top: 100, bottom: 120 }, menu, view).left).toBe(
    168,
  );
  expect(placeNear({ left: -20, top: 100, bottom: 120 }, menu, view).left).toBe(
    8,
  );
});

test("when neither side fits, it takes the bigger one and can scroll", () => {
  const tall = { width: 224, height: 400 };
  const spot = placeNear({ left: 40, top: 200, bottom: 220 }, tall, view);
  expect(spot).toMatchObject({ above: false, top: 226, maxHeight: 326 });
});
