CREATE TABLE `profile_photos` (
	`user_id` text PRIMARY KEY NOT NULL,
	`jpeg` blob NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "profile_photos_jpeg" CHECK(typeof(jpeg) = 'blob' AND length(jpeg) <= 65536)
);
