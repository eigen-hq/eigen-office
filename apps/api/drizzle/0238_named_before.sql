-- Pages from before `named_by_hand` (0237): whether someone named them is not known here (names are
-- encrypted) – none yet, settled once as the server starts (`services/cloud/note-names-backfill.ts`).
ALTER TABLE "cloud_nodes" ALTER COLUMN "named_by_hand" DROP NOT NULL;--> statement-breakpoint
UPDATE "cloud_nodes" SET "named_by_hand" = NULL WHERE "app" = 'pages' AND "kind" = 'file' AND "named_by_hand" = false;
