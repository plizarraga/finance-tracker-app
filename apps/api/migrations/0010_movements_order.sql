DROP INDEX `movements_user_date_idx`;--> statement-breakpoint
CREATE INDEX `movements_user_date_idx` ON `movements` (`user_id`,`date`,`created_at`,`id`);