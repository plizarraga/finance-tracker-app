CREATE TABLE `daily_notices_sent` (
	`session_id` text NOT NULL,
	`local_date` text NOT NULL,
	`notice` text NOT NULL,
	PRIMARY KEY(`session_id`, `local_date`, `notice`),
	FOREIGN KEY (`session_id`) REFERENCES `push_devices`(`session_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "daily_notices_sent_local_date" CHECK(date(local_date) IS local_date)
);
--> statement-breakpoint
CREATE TABLE `notification_preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`templates` integer DEFAULT true NOT NULL,
	`card_payments` integer DEFAULT true NOT NULL,
	`month_closing` integer DEFAULT true NOT NULL,
	`assistants` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `push_devices` (
	`session_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`time_zone` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_devices_endpoint_unique` ON `push_devices` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_devices_user_id_idx` ON `push_devices` (`user_id`);