import type { D1Database } from "@cloudflare/workers-types";
import { type Category, type CategoryChange, type NewCategory, normalizeText } from "contract";
import { personWriter } from "../../core/audit/audit.ts";
import { relabelMovements } from "../movements/movement-search.ts";
import { CATEGORY_AUDIT } from "./category-audit.ts";

type CategoryRow = Omit<Category, "essential" | "archived"> & {
  essential: number;
  archived: number;
};

const toCategory = (row: CategoryRow): Category => ({
  ...row,
  essential: row.essential === 1,
  archived: row.archived === 1,
});

const SELECT_CATEGORIES = `
  SELECT id, name, kind, essential, archived_at IS NOT NULL AS archived
  FROM categories WHERE user_id = ?1`;

const selectOne = (db: D1Database, userId: string, id: string) =>
  db.prepare(`${SELECT_CATEGORIES} AND id = ?2`).bind(userId, id);

export async function findCategories(db: D1Database, userId: string): Promise<Category[]> {
  const { results } = await db
    .prepare(`${SELECT_CATEGORIES} ORDER BY kind, name_search, id`)
    .bind(userId)
    .all<CategoryRow>();
  return results.map(toCategory);
}

/** Todas las escrituras son de la persona y quedan en la bitácora. */
const writeAudited = personWriter<CategoryRow>(CATEGORY_AUDIT);

type WriteResult = { written: boolean; current: Category | undefined };

/** No inserta si ya existe el `id` o el nombre; `current` es lo que quedó con ese `id`. */
export async function insertCategory(
  db: D1Database,
  userId: string,
  id: string,
  input: NewCategory,
): Promise<WriteResult> {
  const [inserted, found] = await writeAudited(db, userId, id, [
    db
      .prepare(
        `INSERT INTO categories (user_id, id, name, name_search, kind, essential, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
         ON CONFLICT DO NOTHING RETURNING id`,
      )
      .bind(
        userId,
        id,
        input.name,
        normalizeText(input.name),
        input.kind,
        Number(input.essential),
        Date.now(),
      ),
    selectOne(db, userId, id),
  ]);
  return result(inserted, found);
}

/** Cambia solo lo que venga en `change`. No escribe si el nombre ya es de otra del mismo tipo. */
export async function updateCategory(
  db: D1Database,
  userId: string,
  id: string,
  { name, essential }: CategoryChange,
): Promise<WriteResult> {
  const update = db
    .prepare(
      `UPDATE OR IGNORE categories SET
         name = COALESCE(?3, name), name_search = COALESCE(?4, name_search),
         essential = COALESCE(?5, essential), updated_at = ?6
       WHERE user_id = ?1 AND id = ?2 RETURNING id`,
    )
    .bind(
      userId,
      id,
      name ?? null,
      name === undefined ? null : normalizeText(name),
      essential === undefined ? null : Number(essential),
      Date.now(),
    );
  const relabel = name === undefined ? [] : [relabelMovements(db, userId, "category_id", id)];
  const results = await writeAudited(db, userId, id, [
    update,
    selectOne(db, userId, id),
    ...relabel,
  ]);
  return result(results[0], results[1]);
}

export async function updateCategoryArchived(
  db: D1Database,
  userId: string,
  id: string,
  archived: boolean,
): Promise<Category | undefined> {
  const now = Date.now();
  const [, found] = await writeAudited(
    db,
    userId,
    id,
    [
      db
        .prepare(
          `UPDATE categories SET archived_at = ?3, updated_at = ?4
         WHERE user_id = ?1 AND id = ?2 AND (archived_at IS NULL) = ?5`,
        )
        .bind(userId, id, archived ? now : null, now, Number(archived)),
      selectOne(db, userId, id),
    ],
    archived ? "archive" : "restore",
  );
  return result(undefined, found).current;
}

function result(
  written: { results: unknown[] } | undefined,
  found: { results: CategoryRow[] } | undefined,
): WriteResult {
  const row = found?.results[0];
  return { written: Boolean(written?.results.length), current: row && toCategory(row) };
}
