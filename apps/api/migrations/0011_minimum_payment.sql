-- Escrita a mano: Drizzle rehace la tabla para agregar un CHECK. SQLite lo admite en una columna nueva, y así no se copia ningún corte.
ALTER TABLE `card_statements` ADD `minimum_cents` integer CONSTRAINT "card_statements_minimum_cents" CHECK(minimum_cents IS NULL OR (typeof(minimum_cents) = 'integer' AND minimum_cents BETWEEN 1 AND bank_cents));
