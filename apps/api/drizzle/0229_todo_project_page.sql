ALTER TABLE "todo_projects" ADD COLUMN "page_id" text;--> statement-breakpoint
ALTER TABLE "todo_projects" ADD CONSTRAINT "todo_projects_page_id_cloud_nodes_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."cloud_nodes"("id") ON DELETE set null ON UPDATE no action;
