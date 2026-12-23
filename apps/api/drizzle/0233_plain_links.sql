-- Whether the addresses in a to-do's description or an event's notes stay plain links: an AI wrote
-- them, a preview would ask them before anyone clicks (`services/plain-links.ts`).
ALTER TABLE "calendar_events" ADD COLUMN "plain_links" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "todos" ADD COLUMN "plain_links" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Those an agent made: kept so when the agent is deleted (its name on them goes then).
UPDATE "todos" SET "plain_links" = true WHERE "created_by_agent" IS NOT NULL;
