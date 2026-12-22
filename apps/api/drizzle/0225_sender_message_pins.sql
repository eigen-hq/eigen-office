ALTER TABLE "sender_messages" ADD COLUMN "pinned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sender_messages" ADD COLUMN "pinned_by" text;--> statement-breakpoint
ALTER TABLE "sender_messages" ADD CONSTRAINT "sender_messages_pinned_by_users_id_fk" FOREIGN KEY ("pinned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
