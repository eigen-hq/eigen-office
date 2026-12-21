ALTER TABLE "sender_pins" DROP CONSTRAINT "sender_pins_target_check";--> statement-breakpoint
ALTER TABLE "sender_pins" ADD COLUMN "message_id" text;--> statement-breakpoint
ALTER TABLE "sender_pins" ADD CONSTRAINT "sender_pins_message_id_mail_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."mail_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sender_pins_message_idx" ON "sender_pins" USING btree ("user_id","message_id");--> statement-breakpoint
ALTER TABLE "sender_pins" ADD CONSTRAINT "sender_pins_target_check" CHECK (num_nonnulls("sender_pins"."channel_id", "sender_pins"."agent_id", "sender_pins"."thread_id", "sender_pins"."message_id") = 1);