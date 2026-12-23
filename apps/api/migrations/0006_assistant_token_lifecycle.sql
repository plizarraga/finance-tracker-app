ALTER TABLE `assistants` ADD `token_version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `assistants` ADD `expires_in_days` integer;--> statement-breakpoint
ALTER TABLE `assistants` ADD `expires_at` integer;--> statement-breakpoint
ALTER TABLE `assistants` ADD `deleted_at` integer;