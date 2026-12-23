CREATE TABLE `accounts` (
	`id` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`name_search` text NOT NULL,
	`kind` text NOT NULL,
	`opening_cents` integer NOT NULL,
	`opening_date` text NOT NULL,
	`earns_yield` integer NOT NULL,
	`sort_order` integer NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "accounts_kind" CHECK(kind IN ('checking', 'cash', 'voucher', 'investment', 'credit')),
	CONSTRAINT "accounts_opening_date" CHECK(date(opening_date) IS opening_date),
	CONSTRAINT "accounts_opening_cents" CHECK(typeof(opening_cents) = 'integer')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_user_name_unique` ON `accounts` (`user_id`,`name`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`name_search` text NOT NULL,
	`kind` text NOT NULL,
	`essential` integer NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "categories_kind" CHECK(kind IN ('expense', 'income'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_user_kind_name_unique` ON `categories` (`user_id`,`kind`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `categories_user_id_kind_unique` ON `categories` (`user_id`,`id`,`kind`);--> statement-breakpoint
CREATE TABLE `movements` (
	`id` text NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`date` text NOT NULL,
	`cents` integer NOT NULL,
	`account_id` text NOT NULL,
	`to_account_id` text,
	`category_id` text,
	`name` text NOT NULL,
	`note` text NOT NULL,
	`search` text NOT NULL,
	`source` text NOT NULL,
	`import_ref` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`account_id`) REFERENCES `accounts`(`user_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`,`to_account_id`) REFERENCES `accounts`(`user_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`,`category_id`,`type`) REFERENCES `categories`(`user_id`,`id`,`kind`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "movements_type" CHECK(type IN ('expense', 'income', 'transfer', 'adjustment')),
	CONSTRAINT "movements_date" CHECK(date(date) IS date),
	CONSTRAINT "movements_cents" CHECK(typeof(cents) = 'integer' AND CASE type WHEN 'adjustment' THEN cents <> 0 ELSE cents >= 0 END),
	CONSTRAINT "movements_to_account" CHECK((type = 'transfer') = (to_account_id IS NOT NULL) AND to_account_id IS NOT account_id),
	CONSTRAINT "movements_category" CHECK((type IN ('expense', 'income')) = (category_id IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX `movements_user_date_idx` ON `movements` (`user_id`,`date`,`id`);--> statement-breakpoint
CREATE INDEX `movements_user_type_date_idx` ON `movements` (`user_id`,`type`,`date`,`category_id`,`cents`,`search`);--> statement-breakpoint
CREATE INDEX `movements_user_category_idx` ON `movements` (`user_id`,`category_id`,`date`,`type`,`cents`);--> statement-breakpoint
CREATE INDEX `movements_user_account_idx` ON `movements` (`user_id`,`account_id`,`date`,`type`,`cents`);--> statement-breakpoint
CREATE INDEX `movements_user_to_account_idx` ON `movements` (`user_id`,`to_account_id`,`date`,`cents`) WHERE to_account_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `movements_user_import_ref_unique` ON `movements` (`user_id`,`import_ref`) WHERE import_ref IS NOT NULL;