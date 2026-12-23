CREATE TABLE `card_statements` (
	`user_id` text NOT NULL,
	`account_id` text NOT NULL,
	`statement_date` text NOT NULL,
	`bank_cents` integer NOT NULL,
	`due_date` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `account_id`, `statement_date`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`account_id`) REFERENCES `accounts`(`user_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "card_statements_statement_date" CHECK(date(statement_date) IS statement_date),
	CONSTRAINT "card_statements_due_date" CHECK(date(due_date) IS due_date AND due_date >= statement_date),
	CONSTRAINT "card_statements_bank_cents" CHECK(typeof(bank_cents) = 'integer')
);
--> statement-breakpoint
CREATE TABLE `closing_accounts` (
	`user_id` text NOT NULL,
	`account_id` text NOT NULL,
	`month` text NOT NULL,
	`answered_cents` integer NOT NULL,
	`answered_date` text NOT NULL,
	`pending_ids` text NOT NULL,
	`reconciled_date` text,
	`reconciled_at` integer,
	`closed_cents` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `account_id`, `month`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`account_id`) REFERENCES `accounts`(`user_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`,`month`) REFERENCES `month_closings`(`user_id`,`month`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "closing_accounts_answered_cents" CHECK(typeof(answered_cents) = 'integer'),
	CONSTRAINT "closing_accounts_answered_date" CHECK(date(answered_date) IS answered_date),
	CONSTRAINT "closing_accounts_pending_ids" CHECK(json_valid(pending_ids)),
	CONSTRAINT "closing_accounts_reconciled_date" CHECK(date(reconciled_date) IS reconciled_date),
	CONSTRAINT "closing_accounts_closed_cents" CHECK(typeof(closed_cents) IN ('integer', 'null'))
);
--> statement-breakpoint
CREATE TABLE `credit_limits` (
	`user_id` text NOT NULL,
	`account_id` text NOT NULL,
	`from_date` text NOT NULL,
	`cents` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `account_id`, `from_date`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`account_id`) REFERENCES `accounts`(`user_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "credit_limits_from_date" CHECK(date(from_date) IS from_date),
	CONSTRAINT "credit_limits_cents" CHECK(typeof(cents) = 'integer' AND cents > 0)
);
--> statement-breakpoint
CREATE TABLE `month_closings` (
	`user_id` text NOT NULL,
	`month` text NOT NULL,
	`closed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `month`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "month_closings_month" CHECK(date(month || '-01') IS month || '-01')
);
--> statement-breakpoint
ALTER TABLE `accounts` ADD `statement_day` integer;--> statement-breakpoint
ALTER TABLE `movements` ADD `statement_date` text;