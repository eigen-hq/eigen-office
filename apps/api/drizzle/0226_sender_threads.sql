ALTER TABLE "sender_messages" ADD COLUMN "thread_id" text;--> statement-breakpoint
ALTER TABLE "sender_messages" ADD CONSTRAINT "sender_messages_thread_id_sender_messages_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."sender_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sender_messages_thread_idx" ON "sender_messages" USING btree ("thread_id","seq");
