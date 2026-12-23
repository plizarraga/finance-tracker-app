import { waitFor } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";
import { alerts, button, tap, tapTwice, title } from "@/test/actions";
import { errorOf, field, fill, valueOf } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { USER } from "@/test/signed-in-api";
import { fail, held } from "@/test/stub-api";
import { fillCredentials, signIn } from "../test/login-form.ts";
import { sessionApi } from "../test/session-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

test("sin sesión pide iniciarla", async () => {
  sessionApi();

  openApp("/cuentas");

  expect(await title("Inicia sesión")).toBeTruthy();
});

test("al entrar vuelve a la pantalla que se quería abrir", async () => {
  sessionApi();
  const router = openApp("/cuentas");

  await signIn();

  expect(await title("Cuentas")).toBeTruthy();
  expect(router.state.location.pathname).toBe("/cuentas");
});

test("con datos equivocados lo dice y conserva el correo", async () => {
  const { session } = sessionApi();
  session.signIn = () => fail(401, "Los datos no son correctos.", "invalid_credentials");
  openApp("/login");

  await signIn();

  await waitFor(() => expect(alerts()).toEqual(["Los datos no son correctos."]));
  expect(await valueOf("Correo")).toBe(USER.email);
});

test("con campos vacíos lo dice junto a cada uno, sin preguntarle a la API", async () => {
  const { signIns } = sessionApi();
  openApp("/login");

  await tap("Entrar");

  await waitFor(async () => expect(await errorOf("Correo")).toBe("Escribe tu correo."));
  expect(await errorOf("Contraseña")).toBe("Escribe tu contraseña.");
  expect(signIns()).toEqual([]);
});

test("con campos vacíos, el foco queda en el correo", async () => {
  sessionApi();
  openApp("/login");
  const email = await field("Correo");

  await tap("Entrar");

  await waitFor(() => expect(document.activeElement).toBe(email));
});

test("al escribir el correo se quita su error, y el de la contraseña sigue", async () => {
  sessionApi();
  openApp("/login");
  const email = await field("Correo");
  const password = await field("Contraseña");
  await tap("Entrar");

  await fill("Correo", USER.email);

  await waitFor(() => expect(alerts()).toEqual(["Escribe tu contraseña."]));
  expect(email.getAttribute("aria-invalid")).toBeNull();
  expect(password.getAttribute("aria-invalid")).toBe("true");
});

test("un correo sin forma de correo no llega a la API", async () => {
  const { signIns } = sessionApi();
  openApp("/login");

  await signIn("ana");

  await waitFor(() => expect(alerts()).toEqual(["Revisa tu correo."]));
  expect(signIns()).toEqual([]);
});

test("dos toques en Entrar mandan una sola petición", async () => {
  const { session, signIns } = sessionApi();
  const { respond, release } = held();
  session.signIn = respond;
  openApp("/login");
  await fillCredentials();

  await tapTwice("Entrar");
  await button("Entrando…");
  await release();

  expect(await title("¿Qué registras?")).toBeTruthy();
  expect(signIns()).toHaveLength(1);
});

test("sin conexión lo dice, en vez de culpar a los datos", async () => {
  const { session } = sessionApi();
  openApp("/login");
  await title("Inicia sesión");
  session.isOnline = false;

  await signIn();

  await waitFor(() => expect(alerts()).toEqual([expect.stringContaining("No hay conexión")]));
});

test("con sesión abierta, la pantalla de inicio de sesión lleva a Registrar", async () => {
  sessionApi({ isSignedIn: true });

  openApp("/login");

  expect(await title("¿Qué registras?")).toBeTruthy();
});
