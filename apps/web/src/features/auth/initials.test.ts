import { expect, test } from "vite-plus/test";
import { initialsOf } from "./initials.ts";

test.each([
  ["Ana López", "AL"],
  ["ana maría de la cruz", "AC"],
  ["Ana", "A"],
  ["  Ana   López  ", "AL"],
  ["Ángel Ñúñez", "ÁÑ"],
  // La tilde escrita aparte de su letra, como la guardan algunos teclados.
  ["A\u0301ngel Ruiz", "ÁR"],
  ["«Ana» (López)", "AL"],
  ["Ana 😀", "A"],
  ["", ""],
  ["   ", ""],
  ["—", ""],
])("de «%s» son «%s»", (name, initials) => {
  expect(initialsOf(name)).toBe(initials);
});
