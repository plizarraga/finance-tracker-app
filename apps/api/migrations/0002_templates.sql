CREATE TABLE `templates` (
	`id` text NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`cents` integer,
	`account_id` text NOT NULL,
	`to_account_id` text,
	`category_id` text,
	`note` text NOT NULL,
	`pinned` integer NOT NULL,
	`last_used_at` integer,
	`repeat_months` integer,
	`anchor_day` integer,
	`next_date` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`account_id`) REFERENCES `accounts`(`user_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`,`to_account_id`) REFERENCES `accounts`(`user_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`,`category_id`,`type`) REFERENCES `categories`(`user_id`,`id`,`kind`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "templates_type" CHECK(type IN ('expense', 'income', 'transfer')),
	CONSTRAINT "templates_name" CHECK(name <> ''),
	CONSTRAINT "templates_cents" CHECK(cents IS NULL OR (typeof(cents) = 'integer' AND cents > 0)),
	CONSTRAINT "templates_to_account" CHECK((type = 'transfer') = (to_account_id IS NOT NULL) AND to_account_id IS NOT account_id),
	CONSTRAINT "templates_category" CHECK((type IN ('expense', 'income')) = (category_id IS NOT NULL)),
	CONSTRAINT "templates_repeat_months" CHECK(repeat_months IS NULL OR (typeof(repeat_months) = 'integer' AND repeat_months >= 1)),
	CONSTRAINT "templates_anchor_day" CHECK(anchor_day IS NULL OR (typeof(anchor_day) = 'integer' AND anchor_day BETWEEN 1 AND 31)),
	CONSTRAINT "templates_next_date" CHECK(date(next_date) IS next_date),
	CONSTRAINT "templates_schedule" CHECK((repeat_months IS NULL) = (next_date IS NULL) AND (anchor_day IS NULL) = (next_date IS NULL))
);
--> statement-breakpoint
ALTER TABLE `movements` ADD `template_id` text;--> statement-breakpoint
ALTER TABLE `movements` ADD `template_due_date` text;--> statement-breakpoint
CREATE UNIQUE INDEX `movements_user_template_due_unique` ON `movements` (`user_id`,`template_id`,`template_due_date`) WHERE template_due_date IS NOT NULL;