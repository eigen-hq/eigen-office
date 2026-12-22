CREATE TABLE "workspace_colors" (
	"workspace_id" text NOT NULL,
	"color" text NOT NULL,
	"name" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_colors_workspace_id_color_pk" PRIMARY KEY("workspace_id","color")
);
--> statement-breakpoint
ALTER TABLE "workspace_colors" ADD CONSTRAINT "workspace_colors_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_colors" ADD CONSTRAINT "workspace_colors_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
