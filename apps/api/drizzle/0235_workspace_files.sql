-- The workspace's own files, in no area: a place of its own for what lies at the top of „Dateien“.
-- One per workspace, made when its files are next looked at (`cloudContext`); what lay in the
-- workspace's own area stays there.
ALTER TABLE "cloud_areas" ADD COLUMN "top" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "cloud_areas_top_idx" ON "cloud_areas" USING btree ("workspace_id") WHERE "cloud_areas"."top";
