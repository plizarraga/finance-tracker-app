import {
  ACCOUNT_KINDS,
  ASSISTANT_ACTIONS,
  CATEGORY_KINDS,
  MAX_BODY_BYTES,
  MOVEMENT_TYPES,
  PASSKEY_DEVICES,
  type PasskeyDevice,
  TEMPLATE_TYPES,
} from "contract";
import { sql } from "drizzle-orm";
import {
  blob,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { AuditAction, AuditActor, AuditTargetType } from "../audit/audit.ts";

// Tablas y campos que exige Better Auth 1.7. Los nombres de las propiedades son los suyos.
const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
};

/**
 * Cuándo se creó o cambió la fila, en las tablas que nacieron sin esas columnas (`0008`). `NULL` es que no se sabe: la fila
 * es anterior, o la escribió el Worker de antes mientras se publicaba el nuevo.
 */
const addedCreatedAt = () => integer("created_at", { mode: "timestamp_ms" });
const addedUpdatedAt = () => integer("updated_at", { mode: "timestamp_ms" });

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  ...timestamps,
});

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

/** Los `CHECK` nombran las columnas sin su tabla: con ella dejarían de valer cuando Drizzle rehaga la tabla. */
const oneOf = (column: string, values: readonly string[]) =>
  sql.raw(`${column} IN (${values.map((value) => `'${value}'`).join(", ")})`);

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    token: text("token").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...timestamps,
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ...timestamps,
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/**
 * La pide `@better-auth/passkey`. El alta la escribe `passkeys.repository.ts`, con su bitácora; el contador lo sube el
 * plugin al entrar.
 */
export const passkey = sqliteTable(
  "passkey",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    /** El plugin la llama `name`. Aquí es desde dónde se creó; dónde está guardada sale de `aaguid`. */
    name: text("device").$type<PasskeyDevice>(),
    publicKey: text("public_key").notNull(),
    // Al entrar no se sabe quién es: la passkey se busca solo por su credencial, y no puede haber dos.
    credentialID: text("credential_id").notNull().unique(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: integer("backed_up", { mode: "boolean" }).notNull(),
    transports: text("transports"),
    /** Qué programa o aparato la guarda. Ceros si no lo dijo. */
    aaguid: text("aaguid"),
    // Sin `updated_at`: nadie la edita, y el contador cambia solo.
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("passkey_user_id_idx").on(t.userId),
    check("passkey_device", oneOf("device", PASSKEY_DEVICES)),
  ],
);

/** Intentos por IP (los cuenta Better Auth) y por cuenta (los cuenta `attempt-limit.ts`). */
export const rateLimit = sqliteTable(
  "rate_limit",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull().unique(),
    count: integer("count").notNull(),
    lastRequest: integer("last_request").notNull(),
    // Sin `updated_at`: es un contador temporal que también maneja Better Auth, y se borra al pasar su ventana.
    // Better Auth no la conoce y arma su `INSERT` con este esquema: la pone Drizzle.
    createdAt: addedCreatedAt().$defaultFn(() => new Date()),
  },
  (t) => [index("rate_limit_last_request_idx").on(t.lastRequest)],
);

/*
 * Tablas de la app. La llave es `(user_id, id)`: así las llaves foráneas impiden apuntar a algo de otra
 * persona, y el `id` que manda un cliente no choca con el de otro ni revela que existe.
 */

/** Se compara consigo misma porque `date()` corrige los días que no existen en vez de rechazarlos. */
const isLocalDate = (column: string) => sql.raw(`date(${column}) IS ${column}`);

export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").notNull(),
    userId: userId(),
    name: text("name").notNull(),
    /** `name` normalizado, para armar `movements.search` dentro de SQL. */
    nameSearch: text("name_search").notNull(),
    kind: text("kind", { enum: ACCOUNT_KINDS }).notNull(),
    openingCents: integer("opening_cents").notNull(),
    openingDate: text("opening_date").notNull(),
    earnsYield: integer("earns_yield", { mode: "boolean" }).notNull(),
    sortOrder: integer("sort_order").notNull(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    /** Solo en crédito, de 1 a 28. Sin `CHECK`, porque agregarlo obligaría a rehacer la tabla. */
    statementDay: integer("statement_day"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    uniqueIndex("accounts_user_name_unique").on(t.userId, t.name),
    check("accounts_kind", oneOf("kind", ACCOUNT_KINDS)),
    check("accounts_opening_date", isLocalDate("opening_date")),
    check("accounts_opening_cents", sql`typeof(opening_cents) = 'integer'`),
  ],
);

export const categories = sqliteTable(
  "categories",
  {
    id: text("id").notNull(),
    userId: userId(),
    name: text("name").notNull(),
    nameSearch: text("name_search").notNull(),
    kind: text("kind", { enum: CATEGORY_KINDS }).notNull(),
    essential: integer("essential", { mode: "boolean" }).notNull(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    uniqueIndex("categories_user_kind_name_unique").on(t.userId, t.kind, t.name),
    // La pide la llave foránea de `movements` que exige que la categoría sea de su mismo tipo.
    uniqueIndex("categories_user_id_kind_unique").on(t.userId, t.id, t.kind),
    check("categories_kind", oneOf("kind", CATEGORY_KINDS)),
  ],
);

export const movements = sqliteTable(
  "movements",
  {
    id: text("id").notNull(),
    userId: userId(),
    type: text("type", { enum: MOVEMENT_TYPES }).notNull(),
    date: text("date").notNull(),
    cents: integer("cents").notNull(),
    accountId: text("account_id").notNull(),
    toAccountId: text("to_account_id"),
    categoryId: text("category_id"),
    name: text("name").notNull(),
    note: text("note").notNull(),
    /** Lo arma `movement-search.ts`: lo propio del movimiento, un salto de línea y sus etiquetas. */
    search: text("search").notNull(),
    /** `app` o `import`. Sin `CHECK`, para sumar otros orígenes sin rehacer la tabla. */
    source: text("source").notNull(),
    importRef: text("import_ref"),
    /** Sin llave foránea: borrar una plantilla no toca sus movimientos. */
    templateId: text("template_id"),
    /** La fecha que tocaba. Sin `CHECK`, porque agregarlo obligaría a rehacer la tabla. */
    templateDueDate: text("template_due_date"),
    /** El corte en que entró una compra, solo si no es el que le toca por su fecha. */
    statementDate: text("statement_date"),
    /** El asistente que lo registró. Sin llave foránea, porque agregarla obligaría a rehacer la tabla. */
    assistantId: text("assistant_id"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    foreignKey({
      name: "movements_account_fk",
      columns: [t.userId, t.accountId],
      foreignColumns: [accounts.userId, accounts.id],
    }),
    foreignKey({
      name: "movements_to_account_fk",
      columns: [t.userId, t.toAccountId],
      foreignColumns: [accounts.userId, accounts.id],
    }),
    foreignKey({
      name: "movements_category_fk",
      columns: [t.userId, t.categoryId, t.type],
      foreignColumns: [categories.userId, categories.id, categories.kind],
    }),
    check("movements_type", oneOf("type", MOVEMENT_TYPES)),
    check("movements_date", isLocalDate("date")),
    check(
      "movements_cents",
      sql`typeof(cents) = 'integer' AND CASE type WHEN 'adjustment' THEN cents <> 0 ELSE cents >= 0 END`,
    ),
    check(
      "movements_to_account",
      sql`(type = 'transfer') = (to_account_id IS NOT NULL) AND to_account_id IS NOT account_id`,
    ),
    check("movements_category", sql`(type IN ('expense', 'income')) = (category_id IS NOT NULL)`),
    index("movements_user_date_idx").on(t.userId, t.date, t.createdAt, t.id),
    index("movements_user_type_date_idx").on(
      t.userId,
      t.type,
      t.date,
      t.categoryId,
      t.cents,
      t.search,
    ),
    index("movements_user_category_idx").on(t.userId, t.categoryId, t.date, t.type, t.cents),
    index("movements_user_account_idx").on(t.userId, t.accountId, t.date, t.type, t.cents),
    index("movements_user_to_account_idx")
      .on(t.userId, t.toAccountId, t.date, t.cents)
      .where(sql`to_account_id IS NOT NULL`),
    uniqueIndex("movements_user_import_ref_unique")
      .on(t.userId, t.importRef)
      .where(sql`import_ref IS NOT NULL`),
    // La misma fecha de una plantilla no se paga dos veces.
    uniqueIndex("movements_user_template_due_unique")
      .on(t.userId, t.templateId, t.templateDueDate)
      .where(sql`template_due_date IS NOT NULL`),
  ],
);

export const templates = sqliteTable(
  "templates",
  {
    id: text("id").notNull(),
    userId: userId(),
    type: text("type", { enum: TEMPLATE_TYPES }).notNull(),
    name: text("name").notNull(),
    cents: integer("cents"),
    accountId: text("account_id").notNull(),
    toAccountId: text("to_account_id"),
    categoryId: text("category_id"),
    note: text("note").notNull(),
    pinned: integer("pinned", { mode: "boolean" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    repeatMonths: integer("repeat_months"),
    /** El día elegido, aunque el mes de `next_date` no lo tenga. */
    anchorDay: integer("anchor_day"),
    nextDate: text("next_date"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    foreignKey({
      name: "templates_account_fk",
      columns: [t.userId, t.accountId],
      foreignColumns: [accounts.userId, accounts.id],
    }),
    foreignKey({
      name: "templates_to_account_fk",
      columns: [t.userId, t.toAccountId],
      foreignColumns: [accounts.userId, accounts.id],
    }),
    foreignKey({
      name: "templates_category_fk",
      columns: [t.userId, t.categoryId, t.type],
      foreignColumns: [categories.userId, categories.id, categories.kind],
    }),
    check("templates_type", oneOf("type", TEMPLATE_TYPES)),
    check("templates_name", sql`name <> ''`),
    check("templates_cents", sql`cents IS NULL OR (typeof(cents) = 'integer' AND cents > 0)`),
    check(
      "templates_to_account",
      sql`(type = 'transfer') = (to_account_id IS NOT NULL) AND to_account_id IS NOT account_id`,
    ),
    check("templates_category", sql`(type IN ('expense', 'income')) = (category_id IS NOT NULL)`),
    check(
      "templates_repeat_months",
      sql`repeat_months IS NULL OR (typeof(repeat_months) = 'integer' AND repeat_months >= 1)`,
    ),
    check(
      "templates_anchor_day",
      sql`anchor_day IS NULL OR (typeof(anchor_day) = 'integer' AND anchor_day BETWEEN 1 AND 31)`,
    ),
    check("templates_next_date", isLocalDate("next_date")),
    check(
      "templates_schedule",
      sql`(repeat_months IS NULL) = (next_date IS NULL) AND (anchor_day IS NULL) = (next_date IS NULL)`,
    ),
  ],
);

/** Historial de límites de una tarjeta: vale el último con fecha de hoy o anterior. */
export const creditLimits = sqliteTable(
  "credit_limits",
  {
    userId: userId(),
    accountId: text("account_id").notNull(),
    fromDate: text("from_date").notNull(),
    cents: integer("cents").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.accountId, t.fromDate] }),
    foreignKey({
      name: "credit_limits_account_fk",
      columns: [t.userId, t.accountId],
      foreignColumns: [accounts.userId, accounts.id],
    }),
    check("credit_limits_from_date", isLocalDate("from_date")),
    check("credit_limits_cents", sql`typeof(cents) = 'integer' AND cents > 0`),
  ],
);

/** Lo que dice el banco de cada corte de una tarjeta. */
export const cardStatements = sqliteTable(
  "card_statements",
  {
    userId: userId(),
    accountId: text("account_id").notNull(),
    statementDate: text("statement_date").notNull(),
    bankCents: integer("bank_cents").notNull(),
    dueDate: text("due_date").notNull(),
    /** El pago mínimo, si se capturó. */
    minimumCents: integer("minimum_cents"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.accountId, t.statementDate] }),
    foreignKey({
      name: "card_statements_account_fk",
      columns: [t.userId, t.accountId],
      foreignColumns: [accounts.userId, accounts.id],
    }),
    check("card_statements_statement_date", isLocalDate("statement_date")),
    check(
      "card_statements_due_date",
      sql`date(due_date) IS due_date AND due_date >= statement_date`,
    ),
    check("card_statements_bank_cents", sql`typeof(bank_cents) = 'integer'`),
    check(
      "card_statements_minimum_cents",
      sql`minimum_cents IS NULL OR (typeof(minimum_cents) = 'integer' AND minimum_cents BETWEEN 1 AND bank_cents)`,
    ),
  ],
);

/** El cierre de un mes: abierto mientras `closed_at` sea nulo. */
export const monthClosings = sqliteTable(
  "month_closings",
  {
    userId: userId(),
    month: text("month").notNull(),
    closedAt: integer("closed_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.month] }),
    check("month_closings_month", sql`date(month || '-01') IS month || '-01'`),
  ],
);

export const closingAccounts = sqliteTable(
  "closing_accounts",
  {
    userId: userId(),
    accountId: text("account_id").notNull(),
    month: text("month").notNull(),
    /** Lo que la persona respondió: en crédito, el disponible. */
    answeredCents: integer("answered_cents").notNull(),
    answeredDate: text("answered_date").notNull(),
    /** Ids en JSON y sin llave foránea: repetir la importación borra movimientos y los vuelve a crear. */
    pendingIds: text("pending_ids").notNull(),
    reconciledDate: text("reconciled_date"),
    reconciledAt: integer("reconciled_at", { mode: "timestamp_ms" }),
    /** El saldo que cuadró, desde que se cierra el mes hasta que se reabre. */
    closedCents: integer("closed_cents"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.accountId, t.month] }),
    foreignKey({
      name: "closing_accounts_account_fk",
      columns: [t.userId, t.accountId],
      foreignColumns: [accounts.userId, accounts.id],
    }),
    foreignKey({
      name: "closing_accounts_month_fk",
      columns: [t.userId, t.month],
      foreignColumns: [monthClosings.userId, monthClosings.month],
    }),
    check("closing_accounts_answered_cents", sql`typeof(answered_cents) = 'integer'`),
    check("closing_accounts_answered_date", isLocalDate("answered_date")),
    check("closing_accounts_pending_ids", sql`json_valid(pending_ids)`),
    check("closing_accounts_reconciled_date", isLocalDate("reconciled_date")),
    check("closing_accounts_closed_cents", sql`typeof(closed_cents) IN ('integer', 'null')`),
  ],
);

/** Programas a los que la persona les da un token para usar `/mcp` en su nombre. */
export const assistants = sqliteTable(
  "assistants",
  {
    id: text("id").notNull(),
    userId: userId(),
    name: text("name").notNull(),
    /** SHA-256 del token, que no se guarda. Con 256 bits al azar no hace falta una función lenta. */
    tokenHash: text("token_hash").notNull(),
    canRecord: integer("can_record", { mode: "boolean" }).notNull(),
    timeZone: text("time_zone").notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    /** Sube con cada token nuevo: un cambio dice cuál reemplaza, y de dos a la vez solo entra uno. */
    tokenVersion: integer("token_version").notNull().default(1),
    /** El plazo elegido y el instante en que caduca, contado desde el último token. `null` es «Nunca». */
    expiresInDays: integer("expires_in_days"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    /** Fuera de la lista para siempre. La fila se queda, porque su historial la nombra. */
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    // No empieza por la persona porque la petición solo trae el token: de él sale quién es.
    uniqueIndex("assistants_token_hash_unique").on(t.tokenHash),
    check("assistants_name", sql`name <> ''`),
    check("assistants_expiry", sql`(expires_in_days IS NULL) = (expires_at IS NULL)`),
    check("assistants_deleted", sql`deleted_at IS NULL OR revoked_at IS NOT NULL`),
  ],
);

/** Lo que cada asistente le hizo a un movimiento. Se escribe en el mismo `batch` que el movimiento. */
export const assistantChanges = sqliteTable(
  "assistant_changes",
  {
    id: text("id").notNull(),
    userId: userId(),
    assistantId: text("assistant_id").notNull(),
    /** La clave de idempotencia y lo que se pidió con ella, para reconocer un reintento. */
    requestKey: text("request_key").notNull(),
    request: text("request").notNull(),
    action: text("action", { enum: ASSISTANT_ACTIONS }).notNull(),
    /** Sin llave foránea: el historial sigue aunque el movimiento se borre. */
    movementId: text("movement_id").notNull(),
    /** El movimiento en JSON, antes (nulo en un alta) y después del cambio. */
    beforeState: text("before_state"),
    afterState: text("after_state").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    undoneAt: integer("undone_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    foreignKey({
      name: "assistant_changes_assistant_fk",
      columns: [t.userId, t.assistantId],
      foreignColumns: [assistants.userId, assistants.id],
    }),
    uniqueIndex("assistant_changes_request_unique").on(t.userId, t.assistantId, t.requestKey),
    index("assistant_changes_user_created_idx").on(t.userId, t.createdAt, t.id),
    index("assistant_changes_user_movement_idx").on(t.userId, t.movementId, t.undoneAt),
    check("assistant_changes_action", oneOf("action", ASSISTANT_ACTIONS)),
    check(
      "assistant_changes_before",
      sql`(action = 'create') = (before_state IS NULL) AND (before_state IS NULL OR json_valid(before_state))`,
    ),
    check("assistant_changes_after", sql`json_valid(after_state)`),
  ],
);

/**
 * El dispositivo que recibe avisos en una sesión. La sesión es la llave y se lleva la fila al borrarse: cerrar
 * sesión o cambiar la contraseña apaga los avisos sin que nadie lo recuerde (ADR 0013).
 */
export const pushDevices = sqliteTable(
  "push_devices",
  {
    sessionId: text("session_id")
      .primaryKey()
      .references(() => session.id, { onDelete: "cascade" }),
    userId: userId(),
    /** La dirección que dio el servicio push. Es de un navegador: si otra persona entra ahí, pasa a ser suya. */
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    timeZone: text("time_zone").notNull(),
    /** El último día, en su zona, en que se decidió de qué avisarle. Solo se decide una vez. */
    decidedOn: text("decided_on"),
    ...timestamps,
  },
  (t) => [
    check("push_devices_decided_on", isLocalDate("decided_on")),
    index("push_devices_user_id_idx").on(t.userId),
  ],
);

/** Qué avisos quiere cada quien. Sin fila, todos. */
export const notificationPreferences = sqliteTable("notification_preferences", {
  userId: userId().primaryKey(),
  templates: integer("templates", { mode: "boolean" }).notNull().default(true),
  cardPayments: integer("card_payments", { mode: "boolean" }).notNull().default(true),
  monthClosing: integer("month_closing", { mode: "boolean" }).notNull().default(true),
  assistants: integer("assistants", { mode: "boolean" }).notNull().default(true),
  createdAt: addedCreatedAt(),
  updatedAt: addedUpdatedAt(),
});

/** Los avisos que se decidieron a las 9:00 y aún no salen. Uno que se está mandando ya no está aquí. */
export const pendingNotices = sqliteTable(
  "pending_notices",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => pushDevices.sessionId, { onDelete: "cascade" }),
    /** El `tag` del aviso: dice cuál es, también entre dos tarjetas. */
    notice: text("notice").notNull(),
    createdAt: addedCreatedAt(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.notice] })],
);

/**
 * La foto de perfil, una por persona. Va aparte y no en `user.image`: esa fila se lee en cada petición, para revisar la
 * sesión.
 */
export const profilePhotos = sqliteTable(
  "profile_photos",
  {
    userId: userId().primaryKey(),
    jpeg: blob("jpeg", { mode: "buffer" }).notNull(),
    createdAt: addedCreatedAt(),
    updatedAt: addedUpdatedAt(),
  },
  () => [
    check(
      "profile_photos_jpeg",
      sql`typeof(jpeg) = 'blob' AND length(jpeg) <= ${sql.raw(String(MAX_BODY_BYTES))}`,
    ),
  ],
);

/**
 * La bitácora: quién hizo cada cambio, a qué y cómo era antes y después (ADR 0014). Solo se le añade: dos triggers, que
 * Drizzle no conoce, rechazan `UPDATE` y `DELETE`. Rehacer la tabla los perdería. La escribe `core/audit`.
 */
export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").notNull(),
    userId: userId(),
    actorType: text("actor_type").$type<AuditActor["type"]>().notNull(),
    /** Qué asistente fue; nulo si no fue uno. Sin llave foránea, como el objeto: la fila vale aunque ellos ya no estén. */
    actorId: text("actor_id"),
    action: text("action").$type<AuditAction>().notNull(),
    targetType: text("target_type").$type<AuditTargetType>().notNull(),
    /** Con llave compuesta, sus partes unidas con `/`. */
    targetId: text("target_id").notNull(),
    /** El objeto en JSON, sin secretos. Falta el de antes si se creó, y el de después si se borró. */
    beforeState: text("before_state"),
    afterState: text("after_state"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index("audit_logs_user_target_idx").on(t.userId, t.targetType, t.targetId, t.createdAt),
    check("audit_logs_actor", sql`(actor_type = 'assistant') = (actor_id IS NOT NULL)`),
    check(
      "audit_logs_states",
      sql`before_state IS NOT after_state AND json_valid(COALESCE(before_state, '{}')) AND json_valid(COALESCE(after_state, '{}'))`,
    ),
  ],
);

/**
 * Cómo era cada objeto antes de la escritura en curso. Cada `batch` borra lo suyo al terminar, así que desde fuera
 * siempre está vacía; por eso no lleva fecha.
 */
export const auditDrafts = sqliteTable(
  "audit_drafts",
  {
    userId: userId(),
    targetType: text("target_type").$type<AuditTargetType>().notNull(),
    targetId: text("target_id").notNull(),
    beforeState: text("before_state").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.targetType, t.targetId] })],
);
