-- Several people do a to-do together: their ids in one list instead of the one person's.
ALTER TABLE "todos" ADD COLUMN "assignee_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "todos" SET "assignee_ids" = jsonb_build_array("assignee_id") WHERE "assignee_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "todos" DROP CONSTRAINT "todos_assignee_id_users_id_fk";--> statement-breakpoint
DROP INDEX "todos_assignee_idx";--> statement-breakpoint
ALTER TABLE "todos" DROP COLUMN "assignee_id";
