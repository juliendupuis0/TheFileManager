ALTER TABLE `directory` ADD `pinned` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `file` ADD `pinned` integer DEFAULT false NOT NULL;