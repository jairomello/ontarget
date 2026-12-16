CREATE TABLE `project_members` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'editor' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_project_members_project_user` ON `project_members` (`project_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `ix_project_members_user` ON `project_members` (`user_id`);--> statement-breakpoint
ALTER TABLE `projects` ADD `owner_id` text;--> statement-breakpoint
ALTER TABLE `users` ADD `active` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `last_login_at` integer;--> statement-breakpoint
-- backfill: projetos existentes pertencem ao primeiro usuário da instalação
UPDATE projects SET owner_id = (SELECT id FROM users ORDER BY created_at ASC LIMIT 1) WHERE owner_id IS NULL;
