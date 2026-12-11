-- Managed accounts (OIDC_MANAGED): a session remembers the provider's session it came from (sid, for its back-channel logout), its tokens (encrypted) and when the provider last said it still holds.
ALTER TABLE "sessions" ADD COLUMN "oidc_sid" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "oidc_tokens" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "oidc_checked_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "sessions_oidc_sid_idx" ON "sessions" USING btree ("oidc_sid");
