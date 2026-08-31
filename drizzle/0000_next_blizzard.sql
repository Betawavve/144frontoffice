CREATE TABLE `cloud_saves` (
	`save_id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`object_key` text NOT NULL,
	`game_version` text NOT NULL,
	`schema_version` integer NOT NULL,
	`revision` integer NOT NULL,
	`size_bytes` integer NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_cloud_saves_updated_at` ON `cloud_saves` (`updated_at`);
--> statement-breakpoint
PRAGMA optimize;
