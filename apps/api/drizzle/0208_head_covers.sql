CREATE TABLE "head_covers" (
	"workspace_id" text NOT NULL,
	"user_id" text,
	"head" text NOT NULL,
	"cover" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "head_covers_key" UNIQUE NULLS NOT DISTINCT("workspace_id","user_id","head")
);
--> statement-breakpoint
ALTER TABLE "head_covers" ADD CONSTRAINT "head_covers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "head_covers" ADD CONSTRAINT "head_covers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;