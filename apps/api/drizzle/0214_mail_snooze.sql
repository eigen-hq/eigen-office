ALTER TABLE "mail_messages" ADD COLUMN "snoozed_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD COLUMN "woke_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "mail_messages_snoozed_idx" ON "mail_messages" USING btree ("snoozed_until") WHERE "mail_messages"."snoozed_until" is not null;
