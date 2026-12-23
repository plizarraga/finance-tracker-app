import { expect, test } from "vite-plus/test";
import { isTimeZone, localDateIn } from "./assistants.ts";

test.each([
  ["America/Hermosillo", "2026-03-09"],
  ["UTC", "2026-03-10"],
  ["Asia/Tokyo", "2026-03-10"],
])("a la misma hora, el día en %s es %s", (timeZone, expected) => {
  const at = new Date("2026-03-10T03:00:00Z");

  const date = localDateIn(at, timeZone);

  expect(date).toBe(expected);
});

test.each([
  ["America/Hermosillo", true],
  ["America/Ningún_Lugar", false],
  ["", false],
])("reconoce si «%s» es una zona horaria", (timeZone, expected) => {
  const known = isTimeZone(timeZone);

  expect(known).toBe(expected);
});
