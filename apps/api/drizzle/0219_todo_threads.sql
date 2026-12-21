CREATE TABLE "todo_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"todo_id" text NOT NULL,
	"author_id" text,
	"author_agent_id" text,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "todo_events" (
	"id" text PRIMARY KEY NOT NULL,
	"todo_id" text NOT NULL,
	"actor_id" text,
	"actor_agent_id" text,
	"field" text NOT NULL,
	"from_value" text,
	"to_value" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "todos" ADD COLUMN "parent_id" text;--> statement-breakpoint
ALTER TABLE "todos" ADD COLUMN "triage" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "todo_comments" ADD CONSTRAINT "todo_comments_todo_id_todos_id_fk" FOREIGN KEY ("todo_id") REFERENCES "public"."todos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_comments" ADD CONSTRAINT "todo_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_comments" ADD CONSTRAINT "todo_comments_author_agent_id_cloud_agents_id_fk" FOREIGN KEY ("author_agent_id") REFERENCES "public"."cloud_agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_events" ADD CONSTRAINT "todo_events_todo_id_todos_id_fk" FOREIGN KEY ("todo_id") REFERENCES "public"."todos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_events" ADD CONSTRAINT "todo_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_events" ADD CONSTRAINT "todo_events_actor_agent_id_cloud_agents_id_fk" FOREIGN KEY ("actor_agent_id") REFERENCES "public"."cloud_agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "todo_comments_todo_idx" ON "todo_comments" USING btree ("todo_id","created_at");--> statement-breakpoint
CREATE INDEX "todo_events_todo_idx" ON "todo_events" USING btree ("todo_id","created_at");--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_parent_id_todos_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."todos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "todos_parent_idx" ON "todos" USING btree ("parent_id");