CREATE TABLE `audit_drafts` (
	`user_id` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`before_state` text NOT NULL,
	PRIMARY KEY(`user_id`, `target_type`, `target_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text NOT NULL,
	`user_id` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_id` text,
	`action` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`before_state` text,
	`after_state` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "audit_logs_actor" CHECK((actor_type = 'assistant') = (actor_id IS NOT NULL)),
	CONSTRAINT "audit_logs_states" CHECK(before_state IS NOT after_state AND json_valid(COALESCE(before_state, '{}')) AND json_valid(COALESCE(after_state, '{}')))
);
--> statement-breakpoint
CREATE INDEX `audit_logs_user_target_idx` ON `audit_logs` (`user_id`,`target_type`,`target_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `notification_preferences` ADD `created_at` integer;--> statement-breakpoint
ALTER TABLE `notification_preferences` ADD `updated_at` integer;--> statement-breakpoint
ALTER TABLE `pending_notices` ADD `created_at` integer;--> statement-breakpoint
ALTER TABLE `profile_photos` ADD `created_at` integer;--> statement-breakpoint
ALTER TABLE `profile_photos` ADD `updated_at` integer;--> statement-breakpoint
ALTER TABLE `rate_limit` ADD `created_at` integer;--> statement-breakpoint
-- Escritos a mano: Drizzle no genera triggers.
CREATE TRIGGER `audit_logs_no_update` BEFORE UPDATE ON `audit_logs`
BEGIN
	SELECT RAISE(ABORT, 'audit_logs es de solo añadir');
END;
--> statement-breakpoint
-- Al borrar a la persona se va también su bitácora: cuando el borrado en cascada llega aquí, su fila ya no está.
CREATE TRIGGER `audit_logs_no_delete` BEFORE DELETE ON `audit_logs`
WHEN EXISTS (SELECT 1 FROM `user` WHERE `id` = OLD.`user_id`)
BEGIN
	SELECT RAISE(ABORT, 'audit_logs es de solo añadir');
END;
