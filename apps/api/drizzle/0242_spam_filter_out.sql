-- Office's own spam filter (Rspamd) is gone. What it once put into spam stays there and counts as
-- the provider's say.
UPDATE "mail_threads" SET "spam_by" = 'server' WHERE "spam_by" = 'filter';--> statement-breakpoint
ALTER TABLE "mail_threads" DROP COLUMN "spam_symbols";
