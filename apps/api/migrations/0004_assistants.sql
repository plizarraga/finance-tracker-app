CREATE TABLE `assistant_changes` (
	`id` text NOT NULL,
	`user_id` text NOT NULL,
	`assistant_id` text NOT NULL,
	`request_key` text NOT NULL,
	`request` text NOT NULL,
	`action` text NOT NULL,
	`movement_id` text NOT NULL,
	`before_state` text,
	`after_state` text NOT NULL,
	`created_at` integer NOT NULL,
	`undone_at` integer,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`assistant_id`) REFERENCES `assistants`(`user_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "assistant_changes_action" CHECK(action IN ('create', 'edit')),
	CONSTRAINT "assistant_changes_before" CHECK((action = 'create') = (before_state IS NULL) AND (before_state IS NULL OR json_valid(before_state))),
	CONSTRAINT "assistant_changes_after" CHECK(json_valid(after_state))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assistant_changes_request_unique` ON `assistant_changes` (`user_id`,`assistant_id`,`request_key`);--> statement-breakpoint
CREATE INDEX `assistant_changes_user_created_idx` ON `assistant_changes` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `assistant_changes_user_movement_idx` ON `assistant_changes` (`user_id`,`movement_id`,`undone_at`);--> statement-breakpoint
CREATE TABLE `assistants` (
	`id` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`token_hash` text NOT NULL,
	`can_record` integer NOT NULL,
	`time_zone` text NOT NULL,
	`last_used_at` integer,
	`revoked_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "assistants_name" CHECK(name <> '')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assistants_token_hash_unique` ON `assistants` (`token_hash`);--> statement-breakpoint
ALTER TABLE `movements` ADD `assistant_id` text;