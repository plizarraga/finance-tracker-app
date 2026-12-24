import { env } from "cloudflare:workers";
import { formatMoney, fullDate } from "contract";
import { uniqueId } from "contract/test";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createMarchClosing } from "../closings/test/march-closing.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { templatesOf } from "../templates/test/templates-of.ts";
import { beforeBatch } from "./test/before-batch.ts";
import { type Recorded, type Recorder, recorderOf } from "./test/recorder.ts";

/** Mediodía del 2 de abril en Hermosillo. */
const NOW = new Date("2026-04-02T19:00:00Z");
const RECORD_TOOLS = [
  "correct_movement",
  "record_expense",
  "record_income",
  "record_transfer",
  "record_with_template",
  "undo_change",
];

let my: Ledger;
let mcp: Recorder;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  my = await createLedger(await signedInClient("ana"), {
    Débito: 100_000,
    Efectivo: 20_000,
    Tarjeta: -30_000,
  });
  mcp = await recorderOf(my, { timeZone: "America/Hermosillo" });
  return () => vi.useRealTimers();
});

const signedInOther = async () => createLedger(await signedInClient("beto"));

test("registrar un gasto dice qué guardó y el saldo que quedó", async () => {
  const { body } = await mcp.record({ amount: "123.45", name: "Tacos" });

  expect(body).toMatchObject({
    summary: "Tacos guardado. $123.45 el 2 de abril. «Débito» queda en $876.55.",
    already_recorded: false,
    movement: {
      type: "expense",
      name: "Tacos",
      amount: "123.45",
      date: "2026-04-02",
      account: "Débito",
      category: "Comida",
    },
    balances: [{ account: "Débito", balance: "876.55" }],
  });
});

test("una transferencia sin nombre se dice por su tipo, con el saldo de las dos cuentas", async () => {
  const { body } = await mcp.use("record_transfer", {
    idempotency_key: uniqueId(),
    amount: "300.00",
    account_id: my.bank,
    to_account_id: my.card,
  });

  expect(body.summary).toBe(
    "Transferencia guardado. $300.00 el 2 de abril. «Débito» queda en $700.00 y «Tarjeta» queda en $0.00.",
  );
});

test("un gasto sin nombre se dice por su categoría, y su fecha lleva el año si es otro", async () => {
  const old = await my.account("Antigua", { openingDate: "2025-01-01" });

  const { body } = await mcp.record({ name: "", account_id: old, date: "2025-12-30" });

  expect(body.summary).toBe(
    "Comida guardado. $123.45 el 30 de diciembre de 2025. «Antigua» queda en −$123.45.",
  );
});

test("un ingreso y una transferencia mueven los saldos de sus cuentas", async () => {
  await mcp.use("record_income", {
    idempotency_key: uniqueId(),
    amount: "50",
    account_id: my.bank,
    category_id: my.salary,
  });
  await mcp.use("record_transfer", {
    idempotency_key: uniqueId(),
    amount: "300.5",
    account_id: my.bank,
    to_account_id: my.card,
  });

  const balances = await my.balances();

  expect(balances).toEqual({ Débito: 74_950, Efectivo: 20_000, Tarjeta: 50 });
});

test.each(["12.345", "1,234.50", "-5", "0", "$5", "1e3"])(
  "no acepta el monto «%s» y no guarda nada",
  async (amount) => {
    const reply = await mcp.record({ amount });
    const saved = await my.names();

    expect(reply).toMatchObject({ isError: true, body: { error: "invalid_request" } });
    expect(saved).toEqual([]);
  },
);

test("un monto como número se rechaza: tiene que ser texto", async () => {
  const reply = await mcp.record({ amount: 12.3 });

  expect(reply).toMatchObject({ isError: true, body: { error: "invalid_request" } });
});

test("sin la clave de idempotencia no se registra", async () => {
  const reply = await mcp.record({ idempotency_key: undefined });

  expect(reply).toMatchObject({ isError: true, body: { error: "invalid_request" } });
});

test("sin permiso, las herramientas de registrar no se listan y llamarlas dice por qué no", async () => {
  const reader = await recorderOf(my, { canRecord: false });

  const names = await reader.toolNames();
  const reply = await reader.record();

  expect(names.filter((name) => RECORD_TOOLS.includes(name))).toEqual([]);
  expect(reply).toEqual({
    isError: true,
    body: {
      error: "recording_not_allowed",
      message:
        "Este asistente solo puede consultar. La persona le da permiso de registrar en la app.",
    },
  });
  expect(await my.names()).toEqual([]);
});

test("también lo dice a un cliente con el protocolo de 2025", async () => {
  const reader = await recorderOf(my, { canRecord: false, protocol: "2025" });

  const reply = await reader.record();

  expect(reply).toMatchObject({ isError: true, body: { error: "recording_not_allowed" } });
});

test("quitar el permiso surte efecto en la siguiente petición", async () => {
  const { change_id } = await mcp.recorded();
  await mcp.edit(mcp.id, { canRecord: false });

  const replies = [await mcp.record(), await mcp.undo(change_id)];

  expect(replies).toMatchObject([
    { isError: true, body: { error: "recording_not_allowed" } },
    { isError: true, body: { error: "recording_not_allowed" } },
  ]);
  expect(await my.names()).toEqual(["Tacos"]);
});

test("las herramientas de registrar anuncian que escriben, y las que cambian algo, que lo pisan", async () => {
  const tools = await mcp.tools();
  const writers = tools.filter(({ annotations }) => !annotations?.readOnlyHint);

  expect(writers.map(({ name }) => name).sort()).toEqual(RECORD_TOOLS);
  expect(
    writers.filter(({ annotations }) => annotations?.destructiveHint).map(({ name }) => name),
  ).toEqual(["correct_movement", "undo_change"]);
});

test("repetir la clave con lo mismo devuelve lo ya guardado", async () => {
  const request = mcp.expense();

  const { body: first } = await mcp.use<Recorded>("record_expense", request);
  const { body: second } = await mcp.use<Recorded>("record_expense", request);

  expect(second).toMatchObject({
    already_recorded: true,
    change_id: first.change_id,
    movement: { id: first.movement.id },
    summary:
      "Tacos ya estaba guardado y no se repitió. $123.45 el 2 de abril. «Débito» queda en $876.55.",
  });
  expect(await my.names()).toEqual(["Tacos"]);
});

test.each([
  ["otro monto", { amount: "1.00" }],
  ["otro día", { date: "2026-04-01" }],
])("la misma clave con %s es un error", async (_case, change) => {
  const request = mcp.expense();
  await mcp.recorded(request);

  const reply = await mcp.record({ ...request, ...change });

  expect(reply).toMatchObject({ isError: true, body: { error: "idempotency_key_used" } });
  expect(await my.names()).toEqual(["Tacos"]);
});

test("la misma clave en otra herramienta es un error", async () => {
  const { idempotency_key } = mcp.expense();
  await mcp.recorded({ idempotency_key });

  const reply = await mcp.use("record_transfer", {
    idempotency_key,
    amount: "123.45",
    account_id: my.bank,
    to_account_id: my.cash,
  });

  expect(reply).toMatchObject({ isError: true, body: { error: "idempotency_key_used" } });
});

test("dos asistentes pueden usar la misma clave", async () => {
  const other = await recorderOf(my);
  const request = mcp.expense();

  await mcp.recorded(request);
  const { body } = await other.record({ ...request, name: "Café" });

  expect(body).toMatchObject({ already_recorded: false });
  expect((await my.names()).sort()).toEqual(["Café", "Tacos"]);
});

test("dos peticiones a la vez con la misma clave guardan un solo movimiento", async () => {
  const request = mcp.expense();

  const replies = await Promise.all([
    mcp.record(request),
    mcp.record(request),
    mcp.record(request),
  ]);

  expect(replies.map(({ isError }) => isError)).toEqual([false, false, false]);
  expect(new Set(replies.map(({ body }) => body.movement.id)).size).toBe(1);
  expect(await my.names()).toEqual(["Tacos"]);
});

test("reintentar sin fecha pasada la medianoche no falla ni duplica", async () => {
  vi.setSystemTime(new Date("2026-04-03T06:59:00Z"));
  const request = mcp.expense();
  const { movement } = await mcp.recorded(request);
  vi.setSystemTime(new Date("2026-04-03T07:01:00Z"));

  const { body: withoutDate } = await mcp.record(request);
  const { body: withDate } = await mcp.record({ ...request, date: "2026-04-02" });

  expect(movement.date).toBe("2026-04-02");
  expect([withoutDate, withDate]).toMatchObject([
    { already_recorded: true, movement: { id: movement.id, date: "2026-04-02" } },
    { already_recorded: true, movement: { id: movement.id, date: "2026-04-02" } },
  ]);
});

test("hoy es el día en la zona horaria del asistente", async () => {
  vi.setSystemTime(new Date("2026-04-03T05:00:00Z"));
  const inTokyo = await recorderOf(my, { timeZone: "Asia/Tokyo" });

  const here = await mcp.recorded();
  const there = await inTokyo.recorded();

  expect([here.movement.date, there.movement.date]).toEqual(["2026-04-02", "2026-04-03"]);
});

/** El 3 de abril: mañana para el asistente, aunque la app lo acepte por ir un día adelante de UTC. */
const TOMORROW = "2026-04-03";

test("no se registra con fecha posterior a hoy en la zona del asistente", async () => {
  const { id } = await templatesOf(my).createMonthly("2026-04-01");

  const replies = [
    await mcp.record({ date: TOMORROW }),
    await mcp.use("record_with_template", {
      idempotency_key: uniqueId(),
      template_id: id,
      date: TOMORROW,
    }),
  ];

  expect(replies).toMatchObject([
    { isError: true, body: { error: "date_in_future" } },
    { isError: true, body: { error: "date_in_future" } },
  ]);
  expect(await my.names()).toEqual([]);
});

test("no se corrige a una fecha posterior a hoy en la zona del asistente", async () => {
  const { body: movement } = await my.create(my.expense());

  const reply = await mcp.correct(movement.id, { date: TOMORROW });

  expect(reply).toMatchObject({ isError: true, body: { error: "date_in_future" } });
});

test.each([
  ["sin mandar la fecha", {}],
  ["mandando la que ya tenía", { date: TOMORROW }],
])("lo que la app registró con fecha de mañana se corrige %s", async (_case, change) => {
  const { body: movement } = await my.create(my.expense({ date: TOMORROW }));

  const { body } = await mcp.correct(movement.id, { ...change, name: "Cena" });

  expect(body).toMatchObject({ movement: { name: "Cena", date: TOMORROW } });
});

test("un mes cerrado no recibe altas, correcciones ni se deshace lo suyo", async () => {
  const { change_id, movement } = await mcp.recorded({ date: "2026-03-10" });
  await (await createMarchClosing(my, 500_000)).closeAll();

  const replies = [
    await mcp.record({ date: "2026-03-15" }),
    await mcp.correct(movement.id, { name: "Otro" }),
    await mcp.undo(change_id),
  ];

  expect(replies.map(({ isError, body }) => [isError, body["error"]])).toEqual([
    [true, "month_closed"],
    [true, "month_closed"],
    [true, "month_closed"],
  ]);
  expect(await my.names()).toEqual(["Tacos"]);
});

test("reintentar algo ya guardado funciona aunque su mes ya esté cerrado", async () => {
  const request = mcp.expense({ date: "2026-03-10" });
  await mcp.recorded(request);
  await (await createMarchClosing(my, 500_000)).closeAll();

  const { body } = await mcp.record(request);

  expect(body).toMatchObject({ already_recorded: true });
});

test("lo que la app no aceptaría vuelve con el mensaje de la app", async () => {
  await my.accounts.archive(my.cash);

  const { isError, body } = await mcp.record({ account_id: my.cash });

  expect(isError).toBe(true);
  expect(body).toEqual({
    error: "account_archived",
    message: "La cuenta «Efectivo» está archivada. Restáurala para registrar en ella.",
  });
});

test("un alta rechazada no gasta su clave ni deja historial", async () => {
  const request = mcp.expense({ account_id: my.cash });
  await my.accounts.archive(my.cash);
  await mcp.record(request);

  const { changes } = await mcp.changes();
  const { body } = await mcp.record({ ...request, account_id: my.bank });

  expect(changes).toEqual([]);
  expect(body).toMatchObject({ already_recorded: false });
});

test("registrar con una plantilla que ya tocaba usa sus datos y avanza su fecha", async () => {
  const templates = templatesOf(my);
  const { id } = await templates.createMonthly("2026-04-01");

  const { body } = await mcp.use("record_with_template", {
    idempotency_key: uniqueId(),
    template_id: id,
  });

  expect(body).toMatchObject({
    movement: { name: "Celular", amount: "300.00", date: "2026-04-02", account: "Débito" },
  });
  expect(await templates.nextDateOf(id)).toBe("2026-05-01");
});

test("una plantilla a la que le falta más de una semana se registra sin adelantar su fecha", async () => {
  const templates = templatesOf(my);
  const { id } = await templates.createMonthly("2026-04-15");

  await mcp.use("record_with_template", { idempotency_key: uniqueId(), template_id: id });

  expect(await templates.nextDateOf(id)).toBe("2026-04-15");
  expect(await my.names()).toEqual(["Celular"]);
});

const COUNTED = "Cuenta como la del";
const NOT_COUNTED = "No cuenta como la de ninguna fecha; la siguiente es la del";
test.each([
  [
    "ya tocaba",
    "2026-03-31",
    "2026-04-30",
    `${COUNTED} 31 de marzo; la siguiente es la del 30 de abril.`,
  ],
  [
    "toca hoy",
    "2026-04-02",
    "2026-05-02",
    `${COUNTED} 2 de abril; la siguiente es la del 2 de mayo.`,
  ],
  [
    "falta una semana",
    "2026-04-09",
    "2026-05-09",
    `${COUNTED} 9 de abril; la siguiente es la del 9 de mayo.`,
  ],
  ["faltan 8 días", "2026-04-10", "2026-04-10", `${NOT_COUNTED} 10 de abril.`],
])("si %s (%s), la plantilla queda en %s y el resumen lo dice", async (_, due, next, said) => {
  const templates = templatesOf(my);
  const { id } = await templates.createMonthly(due);

  const { body } = await mcp.use("record_with_template", {
    idempotency_key: uniqueId(),
    template_id: id,
  });

  expect(body.summary).toBe(
    `Celular guardado. $300.00 el 2 de abril. «Débito» queda en $700.00. ${said}`,
  );
  expect(body).toMatchObject({ movement: { date: "2026-04-02" }, next_date: next });
  expect(await templates.nextDateOf(id)).toBe(next);
});

test.each([
  ["de un mes al otro", "2026-02-26T19:00:00Z", "2026-03-01", "2026-04-01"],
  ["en el día 31", "2026-03-25T19:00:00Z", "2026-03-31", "2026-04-30"],
])("adelantar %s conserva el día en que se hizo", async (_, now, due, next) => {
  vi.setSystemTime(new Date(now));
  const templates = templatesOf(my);
  const { id } = await templates.createMonthly(due);

  const { body } = await mcp.use("record_with_template", {
    idempotency_key: uniqueId(),
    template_id: id,
  });

  expect(body).toMatchObject({
    movement: { date: now.slice(0, 10) },
    covered_date: due,
    next_date: next,
  });
  expect(await templates.nextDateOf(id)).toBe(next);
});

test("si falta más, cuenta como la siguiente cuando la persona lo dice; repetirlo y deshacerlo no la descuadran", async () => {
  const templates = templatesOf(my);
  const { id } = await templates.createMonthly("2026-04-30");
  const request = { idempotency_key: uniqueId(), template_id: id, for_next_date: true };

  const { body: saved } = await mcp.use<Recorded>("record_with_template", request);
  const { body: repeated } = await mcp.use("record_with_template", request);
  const advanced = await templates.nextDateOf(id);
  await mcp.undo(saved.change_id);

  const dates = { covered_date: "2026-04-30", next_date: "2026-05-30" };
  expect(saved).toMatchObject({ already_recorded: false, ...dates });
  expect(repeated).toMatchObject({ already_recorded: true, ...dates });
  expect(advanced).toBe("2026-05-30");
  expect(await templates.nextDateOf(id)).toBe("2026-04-30");
  expect(await my.names()).toEqual([]);
});

test.each([
  ["se borró", (templates: ReturnType<typeof templatesOf>, id: string) => templates.remove(id)],
  [
    "ya no se repite",
    (templates: ReturnType<typeof templatesOf>, id: string) =>
      templates.edit(id, templates.template({ repeatMonths: null, nextDate: null })),
  ],
])(
  "si la plantilla %s después, repetir la clave sigue diciendo de qué fecha contó",
  async (_, change) => {
    const templates = templatesOf(my);
    const { id } = await templates.createMonthly("2026-04-01");
    const request = { idempotency_key: uniqueId(), template_id: id };
    await mcp.use("record_with_template", request);
    await change(templates, id);

    const { body } = await mcp.use("record_with_template", request);

    expect(body).toMatchObject({ already_recorded: true, covered_date: "2026-04-01" });
    expect(body.summary).toMatch(/ Cuenta como la del 1 de abril\.$/);
    expect(body).not.toHaveProperty("next_date");
  },
);

test("la fecha de la plantilla lleva el año solo si es otro", async () => {
  const templates = templatesOf(my);
  const { body: yearly } = await templates.create(
    templates.monthly("2026-04-02", { repeatMonths: 12 }),
  );

  const { body } = await mcp.use("record_with_template", {
    idempotency_key: uniqueId(),
    template_id: yearly.id,
  });

  expect(body.summary).toContain(
    " Cuenta como la del 2 de abril; la siguiente es la del 2 de abril de 2027.",
  );
});

test("decir que no es la siguiente es igual que no decirlo", async () => {
  const { id } = await templatesOf(my).createMonthly("2026-04-30");
  const request = { idempotency_key: uniqueId(), template_id: id };
  await mcp.use("record_with_template", { ...request, for_next_date: false });

  const { body } = await mcp.use("record_with_template", request);

  expect(body).toMatchObject({ already_recorded: true, next_date: "2026-04-30" });
});

test("una plantilla sin fecha no habla de fechas, y no se puede registrar como la siguiente", async () => {
  const templates = templatesOf(my);
  const { body: template } = await templates.create(templates.template());
  const request = { idempotency_key: uniqueId(), template_id: template.id };

  const rejected = await mcp.use("record_with_template", { ...request, for_next_date: true });
  const { body } = await mcp.use("record_with_template", request);

  expect(rejected).toMatchObject({ isError: true, body: { error: "template_without_date" } });
  expect(body.summary).toMatch(/queda en \$\d+\.00\.$/);
  expect(body).not.toHaveProperty("next_date");
});

test("reintentar con la plantilla ya avanzada devuelve lo mismo y no avanza otra vez", async () => {
  const templates = templatesOf(my);
  const { id } = await templates.createMonthly("2026-04-01");
  const request = { idempotency_key: uniqueId(), template_id: id };
  await mcp.use("record_with_template", request);

  const { body } = await mcp.use("record_with_template", request);

  expect(body).toMatchObject({ already_recorded: true });
  expect(await templates.nextDateOf(id)).toBe("2026-05-01");
  expect(await my.names()).toEqual(["Celular"]);
});

test("una plantilla sin monto lo pide, y con él se registra", async () => {
  const templates = templatesOf(my);
  const { body: template } = await templates.create(templates.template({ cents: null }));
  const request = { idempotency_key: uniqueId(), template_id: template.id };

  const missing = await mcp.use("record_with_template", request);
  const given = await mcp.use("record_with_template", { ...request, amount: "55.10" });

  expect(missing).toMatchObject({ isError: true, body: { error: "amount_missing" } });
  expect(given).toMatchObject({ isError: false, body: { movement: { amount: "55.10" } } });
});

test("corregir cambia solo lo que se manda", async () => {
  const { body: before } = await my.create(my.expense({ name: "Tacos", note: "Con Eva" }));

  const { body } = await mcp.correct(before.id, { amount: "20.00" });

  expect(body).toMatchObject({
    movement: { id: before.id, name: "Tacos", note: "Con Eva", amount: "20.00", date: before.date },
    balances: [{ account: "Débito", balance: "980.00" }],
    summary: `Tacos corregido. $20.00 el ${fullDate(before.date, "2026-04-02")}. «Débito» queda en $980.00.`,
  });
});

test("repetir una corrección dice que ya estaba, y si después se borró, también", async () => {
  const { movement } = await mcp.recorded();
  const change = { idempotency_key: uniqueId(), amount: "20.00" };
  await mcp.correct(movement.id, change);

  const { body: repeated } = await mcp.correct(movement.id, change);
  await my.remove(movement.id);
  const { body: gone } = await mcp.correct(movement.id, change);

  expect(repeated.summary).toBe(
    "Tacos ya estaba corregido y no se repitió. $20.00 el 2 de abril. «Débito» queda en $980.00.",
  );
  expect(gone.summary).toBe(
    "Tacos ya estaba corregido, pero lo borraste después. $20.00 el 2 de abril. «Débito» queda en $1,000.00.",
  );
});

test("si la persona cambia el movimiento justo antes de corregirlo, no se pierde lo suyo", async () => {
  const { body: movement } = await my.create(my.expense({ name: "Tacos" }));
  vi.setSystemTime(new Date("2026-04-02T20:00:00Z"));
  const db = beforeBatch(env.DB, () => my.edit(movement.id, my.expense({ name: "Mío" })));
  const slow = await recorderOf(my, { db });

  const reply = await slow.correct(movement.id, { amount: "20.00" });

  expect(reply).toMatchObject({ isError: true, body: { error: "changed_meanwhile" } });
  expect(await my.names()).toEqual(["Mío"]);
});

test.each([
  ["sin decir qué cambia", {}, "invalid_request"],
  ["con un tipo", { type: "adjustment" }, "invalid_request"],
  ["con cuenta de destino en un gasto", { to_account_id: uniqueId() }, "destination_not_allowed"],
])("no se corrige %s", async (_case, change, error) => {
  const { body: movement } = await my.create(my.expense());

  const reply = await mcp.correct(movement.id, change);

  expect(reply).toMatchObject({ isError: true, body: { error } });
});

test("una transferencia no recibe categoría al corregirla", async () => {
  const { body: movement } = await my.create(my.transfer());

  const reply = await mcp.correct(movement.id, { category_id: my.food });

  expect(reply).toMatchObject({ isError: true, body: { error: "category_not_allowed" } });
});

test("ninguna herramienta crea ni corrige un ajuste", async () => {
  const { body: adjustment } = await my.create(my.adjustment({ cents: -300 }));

  const replies = [
    await mcp.record({ type: "adjustment" }),
    await mcp.record({ amount: "-3.00" }),
    await mcp.correct(adjustment.id, { amount: "5.00" }),
  ];
  const totals = await my.totals({ type: "adjustment" });

  expect(replies.map(({ body }) => body.error)).toEqual([
    "invalid_request",
    "invalid_request",
    "adjustment_only_in_app",
  ]);
  expect(totals).toMatchObject([{ count: 1, cents: -300 }]);
});

test("deshacer un alta borra el movimiento y regresa la fecha de su plantilla", async () => {
  const templates = templatesOf(my);
  const { id } = await templates.createMonthly("2026-04-01");
  const { body: saved } = await mcp.use<Recorded>("record_with_template", {
    idempotency_key: uniqueId(),
    template_id: id,
  });

  const { body } = await mcp.undo(saved.change_id);

  expect(body).toMatchObject({
    summary: "Se borró «Celular». «Débito» queda en $1,000.00.",
    already_undone: false,
    balances: [{ balance: "1000.00" }],
  });
  expect(await my.names()).toEqual([]);
  expect(await templates.nextDateOf(id)).toBe("2026-04-01");
});

test("deshacer una corrección deja el movimiento exactamente como estaba", async () => {
  const { body: before } = await my.create(my.expense({ name: "Tacos", note: "Con Eva" }));
  vi.setSystemTime(new Date("2026-04-02T20:00:00Z"));
  const { body: saved } = await mcp.correct(before.id, {
    name: "Cena",
    amount: "9.99",
    date: "2026-04-01",
    account_id: my.cash,
  });

  const { body: undone } = await mcp.undo(saved.change_id);
  const { body: again } = await mcp.undo(saved.change_id);
  const { movements } = await my.page({ q: "tacos" });

  expect(movements).toEqual([before]);
  const balance = `«Débito» queda en ${formatMoney(100_000 - before.cents)}.`;
  expect(undone.summary).toBe(`«Tacos» volvió a como estaba. ${balance}`);
  expect(again.summary).toBe(`Ya se había deshecho: «Tacos» volvió a como estaba. ${balance}`);
});

test("una corrección se deshace aunque su cuenta de antes ya esté archivada", async () => {
  const { body: before } = await my.create(my.expense({ accountId: my.cash, cents: 1_000 }));
  const { body: saved } = await mcp.correct(before.id, { account_id: my.bank });
  await my.accounts.archive(my.cash);

  const { body } = await mcp.undo(saved.change_id);

  expect(body).toMatchObject({ restored: { account: "Efectivo", amount: "10.00" } });
});

test("deshacer dos veces, también a la vez, no hace daño", async () => {
  const { change_id } = await mcp.recorded();

  const replies = await Promise.all([mcp.undo(change_id), mcp.undo(change_id)]);
  const { body: later } = await mcp.undo(change_id);

  expect(replies.map(({ isError }) => isError)).toEqual([false, false]);
  expect(later).toMatchObject({
    already_undone: true,
    summary: "Ya se había deshecho: se borró «Tacos». «Débito» queda en $1,000.00.",
  });
  expect(await my.balances()).toMatchObject({ Débito: 100_000 });
});

test("lo que la persona cambió después no se pisa al deshacer", async () => {
  const created = await mcp.recorded();
  const { body: other } = await my.create(my.expense({ name: "Café" }));
  const { body: corrected } = await mcp.correct(other.id, { name: "Cena" });
  await my.edit(created.movement.id, my.expense({ name: "Mío" }));
  await my.edit(other.id, my.expense({ name: "Mío también" }));

  const replies = [await mcp.undo(created.change_id), await mcp.undo(corrected.change_id)];

  expect(replies).toMatchObject([
    { isError: true, body: { error: "movement_changed_later" } },
    { isError: true, body: { error: "movement_changed_later" } },
  ]);
  expect((await my.names()).sort()).toEqual(["Mío", "Mío también"]);
});

test("un alta corregida por el asistente se deshace después de deshacer la corrección", async () => {
  const created = await mcp.recorded();
  const { body: corrected } = await mcp.correct(created.movement.id, { name: "Cena" });

  const early = await mcp.undo(created.change_id);
  await mcp.undo(corrected.change_id);
  const late = await mcp.undo(created.change_id);

  expect([early.isError, late.isError]).toEqual([true, false]);
  expect(await my.names()).toEqual([]);
});

test("lo que la persona borró no se deshace, y si lo restauró ya es suyo", async () => {
  const { change_id, movement } = await mcp.recorded({ date: "2026-04-01" });
  await my.remove(movement.id);

  const gone = await mcp.undo(change_id);
  await my.create({
    ...my.expense({ name: "Tacos", cents: 12_345, date: "2026-04-01" }),
    id: movement.id,
    restore: true,
  });
  const restored = await mcp.undo(change_id);

  expect([gone, restored]).toMatchObject([
    { isError: true, body: { error: "movement_gone" } },
    { isError: true, body: { error: "movement_changed_later" } },
  ]);
  expect(await my.names()).toEqual(["Tacos"]);
});

test("una corrección no se deshace si la persona borró y restauró el movimiento: ya es suyo", async () => {
  const { body: movement } = await my.create(my.expense({ name: "Tacos" }));
  const { body: corrected } = await mcp.correct(movement.id, { name: "Cena" });
  await my.remove(movement.id);
  vi.setSystemTime(new Date("2026-04-02T20:00:00Z"));
  await my.create({ ...my.expense({ name: "Cena" }), id: movement.id, restore: true });

  const reply = await mcp.undo(corrected.change_id);

  expect(reply).toMatchObject({ isError: true, body: { error: "movement_changed_later" } });
  expect(await my.names()).toEqual(["Cena"]);
});

test("repetir la clave de algo que la persona borró lo dice y no lo vuelve a guardar", async () => {
  const request = mcp.expense();
  const { movement } = await mcp.recorded(request);
  await my.remove(movement.id);

  const { body } = await mcp.record(request);

  expect(body).toMatchObject({
    already_recorded: true,
    deleted_later: true,
    summary:
      "Tacos ya estaba guardado, pero lo borraste después. $123.45 el 2 de abril. «Débito» queda en $1,000.00.",
  });
  expect(await my.names()).toEqual([]);
});

test("repetir la clave de algo deshecho no lo vuelve a guardar", async () => {
  const request = mcp.expense();
  const { change_id } = await mcp.recorded(request);
  await mcp.undo(change_id);

  const reply = await mcp.record(request);

  expect(reply).toMatchObject({ isError: true, body: { error: "change_undone" } });
  expect(await my.names()).toEqual([]);
});

test("un asistente no deshace lo de otro, ni de la misma persona", async () => {
  const { change_id } = await mcp.recorded();
  const sibling = await recorderOf(my);
  const stranger = await recorderOf(await signedInOther());

  const replies = [await sibling.undo(change_id), await stranger.undo(change_id)];

  expect(replies.map(({ body }) => body["error"])).toEqual([
    "change_not_found",
    "change_not_found",
  ]);
  expect(await my.names()).toEqual(["Tacos"]);
});

test("ninguna herramienta de registrar alcanza lo de otra persona", async () => {
  const template = await templatesOf(my).createMonthly("2026-04-01");
  const { body: movement } = await my.create(my.expense({ name: "De Ana" }));
  const theirs = await signedInOther();
  const stranger = await recorderOf(theirs);
  const key = () => ({ idempotency_key: uniqueId(), amount: "1.00" });

  const replies = [
    await stranger.record({ account_id: my.bank }),
    await stranger.record({ category_id: my.food }),
    await stranger.use("record_income", {
      ...key(),
      account_id: my.bank,
      category_id: theirs.salary,
    }),
    await stranger.use("record_transfer", {
      ...key(),
      account_id: theirs.bank,
      to_account_id: my.bank,
    }),
    await stranger.use("record_with_template", { ...key(), template_id: template.id }),
    await stranger.correct(movement.id, { name: "Otro" }),
  ];

  expect(replies.map(({ body }) => (body as { error?: string }).error)).toEqual([
    "account_not_found",
    "category_not_found",
    "account_not_found",
    "account_not_found",
    "template_not_found",
    "movement_not_found",
  ]);
  expect([await my.names(), await theirs.names()]).toEqual([["De Ana"], []]);
});

test("el historial dice qué hizo cada asistente, cómo estaba antes y si se deshizo", async () => {
  const { change_id, movement } = await mcp.recorded({ date: "2026-04-01" });
  vi.setSystemTime(new Date("2026-04-02T20:00:00Z"));
  await mcp.correct(movement.id, { amount: "9.99" });
  const { body: corrected } = await mcp.correct(movement.id, { name: "Cena" });
  await mcp.undo(corrected.change_id);

  const { changes } = await mcp.changes();
  const created = changes.find(({ id }) => id === change_id);
  const undone = changes.find(({ id }) => id === corrected.change_id);

  expect(changes).toHaveLength(3);
  expect(created).toMatchObject({
    assistantId: mcp.id,
    action: "create",
    movementId: movement.id,
    before: null,
    after: { type: "expense", cents: 12_345, name: "Tacos", date: "2026-04-01" },
    createdAt: NOW.getTime(),
    undoneAt: null,
  });
  expect(undone).toMatchObject({
    action: "edit",
    before: { name: "Tacos", cents: 999 },
    after: { name: "Cena", cents: 999 },
    undoneAt: Date.parse("2026-04-02T20:00:00Z"),
  });
});

test("el historial se lee por páginas y es solo de su dueña", async () => {
  await mcp.recorded({ name: "Primero" });
  vi.setSystemTime(new Date("2026-04-02T20:00:00Z"));
  await mcp.recorded({ name: "Segundo" });
  const stranger = await recorderOf(await signedInOther());

  const first = await mcp.changes({ limit: "1" });
  const second = await mcp.changes({ limit: "1", cursor: first.nextCursor ?? "" });
  const theirs = await stranger.changes();

  expect(first.changes).toMatchObject([{ after: { name: "Segundo" } }]);
  expect(second).toMatchObject({ changes: [{ after: { name: "Primero" } }], nextCursor: null });
  expect(theirs).toEqual({ changes: [], nextCursor: null });
});

test("revocar al asistente conserva su historial", async () => {
  await mcp.recorded();

  await mcp.revoke(mcp.id);
  const { changes } = await mcp.changes();

  expect(changes).toMatchObject([{ assistantId: mcp.id, after: { name: "Tacos" } }]);
});

test("la app no deja historial, y su respuesta no dice qué asistente registró", async () => {
  const { body: own } = await my.create(my.expense({ name: "Mío" }));
  await my.edit(own.id, my.expense({ name: "Mío" }));
  await mcp.recorded();

  const { changes } = await mcp.changes();
  const { movements } = await my.page();

  expect(changes).toHaveLength(1);
  expect(movements.filter((movement) => "assistantId" in movement)).toEqual([]);
});

test.each([
  ["el historial", "assistant_changes"],
  ["el movimiento", "movements"],
])("si no se puede guardar %s, no queda nada", async (_case, table) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await env.DB.prepare(
    `CREATE TRIGGER falla BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT, 'falla'); END`,
  ).run();

  const reply = await mcp.record();
  log.mockRestore();
  const { changes } = await mcp.changes();

  expect(reply).toMatchObject({ isError: true, body: { error: "internal_error" } });
  expect([await my.names(), changes]).toEqual([[], []]);
});
