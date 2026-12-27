import type { QueryClient } from "@tanstack/react-query";
import type { Category, Template } from "contract";
import { forgetUnsaved } from "@/core/http/create-once";
import { type AccountName, savedAccountNamesQuery } from "@/features/accounts/api/account-names";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import { restoredQuery, savedNameQuery, sessionQuery } from "@/features/auth/api/session.queries";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { photoQuery } from "@/features/profile/api/photo.queries";
import { isPhotoUrl } from "@/features/profile/photo-url";
import { templatesQuery } from "@/features/templates/api/templates.queries";
import { tryStorage } from "@/shared/utils/try-storage";

/*
 * Lo que Registrar necesita para pintarse, guardado en el teléfono: la app abre con eso y lo confirma en
 * segundo plano. Van los nombres y las plantillas, y de la persona su nombre y su foto; nunca saldos,
 * movimientos ni el correo. Lo que se registró y falta por enviar lo guarda aparte `outbox-storage.ts`; las altas
 * de otras pantallas, `create-once.ts`.
 */

export const SAVED_DATA_KEY = "saved-data";
/** Se sube si cambia la forma de lo guardado. */
const VERSION = 2;

type SavedData = {
  accounts: AccountName[];
  categories: Category[];
  templates: Template[];
  /** De la persona. Pueden faltar sin que se pierda lo demás; `null` es que no tiene foto. */
  name?: string | undefined;
  photo?: string | null | undefined;
};
type Kind = "string" | "number" | "boolean";
type Shape<T> = Record<keyof T, Kind | `${Kind}?`>;

const ACCOUNT: Shape<AccountName> = { id: "string", name: "string", archived: "boolean" };
const CATEGORY: Shape<Category> = {
  id: "string",
  name: "string",
  kind: "string",
  essential: "boolean",
  archived: "boolean",
};
const TEMPLATE: Shape<Template> = {
  id: "string",
  type: "string",
  name: "string",
  cents: "number?",
  accountId: "string",
  toAccountId: "string?",
  categoryId: "string?",
  note: "string",
  pinned: "boolean",
  lastUsedAt: "number?",
  repeatMonths: "number?",
  anchorDay: "number?",
  nextDate: "string?",
};

function isListOf<T>(list: unknown, shape: Shape<T>): list is T[] {
  const fields = Object.entries<string>(shape);
  const hasShape = (item: Record<string, unknown> | null) =>
    fields.every(([field, kind]) => {
      const value = item?.[field];
      return kind.endsWith("?")
        ? value === null || typeof value === kind.slice(0, -1)
        : typeof value === kind;
    });
  return Array.isArray(list) && list.every(hasShape);
}

function read(): SavedData | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(SAVED_DATA_KEY) ?? "null") as
      | (Partial<SavedData> & { version?: unknown })
      | null;
    if (data?.version !== VERSION) return undefined;
    const { accounts, categories, templates, name, photo } = data;
    return isListOf(accounts, ACCOUNT) &&
      isListOf(categories, CATEGORY) &&
      isListOf(templates, TEMPLATE)
      ? {
          accounts,
          categories,
          templates,
          name: typeof name === "string" ? name : undefined,
          photo: photo === null || isPhotoUrl(photo) ? photo : undefined,
        }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Pinta lo guardado y, desde ahí, lo mantiene al día y lo borra cuando no hay sesión. */
export function keepSavedData(queryClient: QueryClient): void {
  const saved = read();
  if (saved) {
    // `updatedAt: 0`: se enseña, pero cuenta como viejo y se vuelve a pedir.
    const old = { updatedAt: 0 };
    queryClient.setQueryDefaults(restoredQuery.queryKey, { gcTime: Infinity });
    queryClient.setQueryDefaults(savedAccountNamesQuery.queryKey, { gcTime: Infinity });
    queryClient.setQueryData(templatesQuery.queryKey, saved.templates, old);
    queryClient.setQueryData(categoriesQuery.queryKey, saved.categories, old);
    queryClient.setQueryData(savedAccountNamesQuery.queryKey, saved.accounts);
    // Con `undefined` no se pone nada: es lo que no se sabe.
    queryClient.setQueryDefaults(savedNameQuery.queryKey, { gcTime: Infinity });
    queryClient.setQueryData(savedNameQuery.queryKey, saved.name);
    queryClient.setQueryData(photoQuery.queryKey, saved.photo, old);
    queryClient.setQueryData(restoredQuery.queryKey, true);
  }

  const kept = [accountsQuery, categoriesQuery, templatesQuery, sessionQuery, photoQuery].map(
    ({ queryKey }) => queryKey[0],
  );
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    const key = (event.query.queryKey as unknown[])[0];
    const hasNoSession = queryClient.getQueryData(sessionQuery.queryKey) === null;
    if (hasNoSession) {
      if (key === "session") {
        // Al cerrarla o al vencer se va todo, también lo que estaba en memoria: puede entrar otra persona.
        // Lo que falta por enviar se queda: es la única copia, y se sabe de quién es.
        tryStorage(() => localStorage.removeItem(SAVED_DATA_KEY));
        forgetUnsaved(queryClient);
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "session" });
      }
      return;
    }
    if (kept.includes(key as string)) save(queryClient);
  });
}

/** Guarda lo que hay en memoria. Lo que esta pantalla no pidió se queda como estaba en el teléfono. */
function save(queryClient: QueryClient) {
  const saved = read();
  const accounts =
    queryClient
      .getQueryData(accountsQuery.queryKey)
      ?.accounts.map(({ id, name, archived }) => ({ id, name, archived })) ?? saved?.accounts;
  const categories = queryClient.getQueryData(categoriesQuery.queryKey) ?? saved?.categories;
  const templates = queryClient.getQueryData(templatesQuery.queryKey) ?? saved?.templates;
  if (!accounts || !categories || !templates) return;
  const name = queryClient.getQueryData(sessionQuery.queryKey)?.name ?? saved?.name;
  const known = queryClient.getQueryData(photoQuery.queryKey);
  const photo = known === undefined ? saved?.photo : known;
  const data: SavedData = { accounts, categories, templates, name };
  // La foto es lo que más pesa: si con ella no cabe, se guarda lo demás.
  if (!write({ ...data, photo })) write(data);
}

const write = (data: SavedData) =>
  tryStorage(() =>
    localStorage.setItem(SAVED_DATA_KEY, JSON.stringify({ version: VERSION, ...data })),
  );
