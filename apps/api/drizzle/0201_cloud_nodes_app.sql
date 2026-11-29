ALTER TABLE "cloud_nodes" ADD COLUMN "app" text;--> statement-breakpoint
DROP TRIGGER "cloud_nodes_touch_update" ON "cloud_nodes";--> statement-breakpoint
CREATE TRIGGER "cloud_nodes_touch_update" BEFORE UPDATE OF "name", "parent_id", "area_id", "owner_id", "current_version_id", "size_bytes", "deleted_at", "color", "app" ON "cloud_nodes" FOR EACH ROW EXECUTE FUNCTION cloud_nodes_touch();
