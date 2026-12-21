ALTER TABLE "cloud_areas" ADD COLUMN "personal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cloud_areas" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "cloud_areas" ADD CONSTRAINT "cloud_areas_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cloud_areas_personal_idx" ON "cloud_areas" USING btree ("workspace_id","owner_id") WHERE "cloud_areas"."personal";