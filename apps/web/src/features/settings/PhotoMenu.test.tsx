import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vite-plus/test";
import {
  NEW_PHOTO,
  PHOTO,
  photoApi,
  photoIn,
  photoSrc,
  stubPicture,
} from "@/features/profile/test/photo";
import { alerts, button, sheetOptions, tap, tapInSheet } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail, held, offline, stubApi } from "@/test/stub-api";
import { SETTINGS_PATH } from "./settings-path.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const EDIT = "Editar foto";
const MENU = "Foto de perfil";
const QUESTION = "¿Quitar la foto?";
const FILE = new File(["inventada"], "vacaciones.jpg", { type: "image/jpeg" });

/** Preferencias, con esa foto ya a la vista. */
async function openSettings(photo?: Uint8Array<ArrayBuffer>) {
  const { handlers, ...api } = photoApi(photo);
  const requests = stubApi(handlers);
  openApp(SETTINGS_PATH);
  await screen.findByText("Prueba");
  if (photo) await shown(photo);
  return { ...api, requests };
}

const circle = () => button(EDIT);
const shown = async (photo: Uint8Array) => {
  const photoButton = await circle();
  await waitFor(() => {
    if (photoIn(photoButton)?.src !== photoSrc(photo)) throw new Error("No se ve esa foto");
  });
};
/** El menú abre el selector del teléfono; aquí se le entrega el archivo directo. */
async function choose(file = FILE) {
  await tap(EDIT);
  await userEvent.upload(await screen.findByLabelText("Archivo de la foto"), file);
}
async function remove() {
  await tap(EDIT);
  await tapInSheet(MENU, "Quitar foto");
  await tapInSheet(QUESTION, "Quitar foto");
}
const noSheet = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

test("sin foto se ven las iniciales, y el menú solo deja elegir una", async () => {
  await openSettings();
  const photoButton = await circle();

  await tap(EDIT);

  expect(photoButton.textContent).toBe(`P${EDIT}`);
  expect(await sheetOptions(MENU)).toEqual(["Elegir foto"]);
});

test("con foto se ve en lugar de las iniciales, y el menú también deja quitarla", async () => {
  await openSettings(PHOTO);
  const photoButton = await circle();

  await tap(EDIT);

  expect(photoButton.textContent).toBe(EDIT);
  expect(await sheetOptions(MENU)).toEqual(["Elegir foto", "Quitar foto"]);
});

test("al elegir una se cierra el menú, se guarda y se ve en todos los círculos", async () => {
  stubPicture();
  const { saved } = await openSettings(PHOTO);

  await choose();

  await shown(NEW_PHOTO);
  await noSheet();
  expect(saved.photo).toEqual(NEW_PHOTO);
  expect(photoIn(screen.getByRole("link", { name: "Preferencias" }))?.src).toBe(
    photoSrc(NEW_PHOTO),
  );
});

test.each([
  ["horizontal", 400, 300, [50, 0, 300, 300]],
  ["vertical", 300, 401, [0, 50.5, 300, 300]],
  ["más chica que la foto", 100, 80, [10, 0, 80, 80]],
])("una imagen %s se recorta al centro y llena el cuadro", async (_case, width, height, from) => {
  const crops = stubPicture({ width, height });
  await openSettings();

  await choose();

  await shown(NEW_PHOTO);
  expect(crops).toEqual([{ from, to: [0, 0, 256, 256] }]);
});

test("si no cabe en una petición, baja la calidad hasta que quepa", async () => {
  const LIMIT = 65_536;
  const fits = new Uint8Array(LIMIT).fill(7);
  const qualities: number[] = [];
  stubPicture({
    compress: (quality) => {
      qualities.push(quality);
      return qualities.length < 3 ? new Uint8Array(LIMIT + 1) : fits;
    },
  });
  const { saved } = await openSettings();

  await choose();

  await waitFor(() => expect(saved.photo).toEqual(fits));
  expect(qualities).toEqual(qualities.toSorted((a, b) => b - a));
  expect(new Set(qualities).size).toBe(3);
});

test("una imagen que no se puede leer se dice, y no se manda nada", async () => {
  stubPicture({ isReadable: false });
  const { requests } = await openSettings(PHOTO);

  await choose();

  expect((await screen.findByRole("alert")).textContent).toBe(
    "No se pudo leer esa imagen. Prueba con otra, en JPG o PNG.",
  );
  await shown(PHOTO);
  expect(requests).not.toContain("PUT /profile/photo");
});

test.each([
  ["sin red", offline, /No hay conexión/],
  ["si la API no la acepta", () => fail(422, "Elige otra."), /^Elige otra\.$/],
])("%s, se dice el error y se queda la foto de antes", async (_case, save, message) => {
  stubPicture();
  const { answers } = await openSettings(PHOTO);
  answers.save = save;

  await choose();

  expect((await screen.findByRole("alert")).textContent).toMatch(message);
  await shown(PHOTO);
});

test("si se guardó pero la respuesta se perdió, pregunta cómo quedó y enseña la nueva", async () => {
  stubPicture();
  const { answers, saved } = await openSettings(PHOTO);
  answers.save = (_query, body) => {
    saved.photo = body as Uint8Array<ArrayBuffer>;
    return offline();
  };

  await choose();

  await shown(NEW_PHOTO);
});

test("mientras se guarda no se puede cambiar otra vez, y al reintentar se va el error", async () => {
  stubPicture();
  const { answers } = await openSettings();
  const { save } = answers;
  answers.save = offline;
  await choose();
  await screen.findByRole("alert");
  const saving = held();
  answers.save = saving.respond;

  await choose();

  await waitFor(async () => expect((await circle()).disabled).toBe(true));
  expect(alerts()).toEqual([]);
  answers.save = save;
  await saving.release();
  await waitFor(async () => expect((await circle()).disabled).toBe(false));
});

test("«Quitar foto» pregunta antes, y «Cancelar» la deja", async () => {
  const { requests } = await openSettings(PHOTO);
  await tap(EDIT);
  await tapInSheet(MENU, "Quitar foto");

  await tapInSheet(QUESTION, "Cancelar");

  await noSheet();
  await shown(PHOTO);
  expect(requests).not.toContain("DELETE /profile/photo");
});

test("al quitarla vuelven las iniciales", async () => {
  const { saved } = await openSettings(PHOTO);

  await remove();

  await waitFor(async () => expect((await circle()).textContent).toBe(`P${EDIT}`));
  expect(saved.photo).toBeUndefined();
});

test("si no se pudo quitar, se dice y sigue ahí", async () => {
  const { answers } = await openSettings(PHOTO);
  answers.remove = offline;

  await remove();

  expect((await screen.findByRole("alert")).textContent).toContain("No hay conexión");
  await shown(PHOTO);
});

test("si la foto guardada no se puede pintar, se ven las iniciales", async () => {
  await openSettings(PHOTO);
  const photoButton = await circle();

  fireEvent.error(photoIn(photoButton) as HTMLElement);

  expect(photoButton.textContent).toBe(`P${EDIT}`);
});

test("si no se pudo pedir la foto, se ven las iniciales sin ningún error", async () => {
  const { handlers, answers } = photoApi(PHOTO);
  answers.read = () => fail(404);
  stubApi(handlers);
  openApp(SETTINGS_PATH);

  await screen.findByText("Prueba");

  expect((await circle()).textContent).toBe(`P${EDIT}`);
  expect(alerts()).toEqual([]);
});
