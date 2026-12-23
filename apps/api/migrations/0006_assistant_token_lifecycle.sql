-- Escrita a mano: Drizzle rehace la tabla para agregar un CHECK, y otras la referencian. SQLite lo admite en una columna nueva.
ALTER TABLE `assistants` ADD `token_version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `assistants` ADD `expires_in_days` integer;--> statement-breakpoint
ALTER TABLE `assistants` ADD `expires_at` integer CONSTRAINT "assistants_expiry" CHECK((expires_in_days IS NULL) = (expires_at IS NULL));--> statement-breakpoint
ALTER TABLE `assistants` ADD `deleted_at` integer CONSTRAINT "assistants_deleted" CHECK(deleted_at IS NULL OR revoked_at IS NOT NULL);
