-- Tables and columns no code reads or writes any more: plans and payment, workspace SSO, login by
-- mail link and passkey challenges, the presentations' import, sync and editor, the Writer editor's
-- steps, retired mailbox and AI settings. A column's indexes and foreign keys go with it.
-- Reservations of imports cut off midway stood beside `files_bytes`: those decks are measured anew
-- at the next start.
UPDATE "decks" SET "files_bytes" = NULL WHERE "id" IN (SELECT "deck_id" FROM "revisions" WHERE "reserved_bytes" IS NOT NULL);
--> statement-breakpoint
DROP TABLE IF EXISTS "auth_challenges" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "deck_creations" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "document_edits" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "login_links" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "stripe_events" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "workspace_fonts" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "workspace_masters" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "workspace_removals" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "workspace_sso" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "sender_agent_reads" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_agent_messages" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_agent_chats" CASCADE;
--> statement-breakpoint
ALTER TABLE "cloud_shares"
  DROP COLUMN "seen_at";
--> statement-breakpoint
ALTER TABLE "cloud_versions"
  DROP COLUMN "preview";
--> statement-breakpoint
ALTER TABLE "comments"
  DROP COLUMN "external_status",
  DROP COLUMN "removed_in_source_at",
  DROP COLUMN "ai_summary",
  DROP COLUMN "ai_summary_at";
--> statement-breakpoint
ALTER TABLE "decks"
  DROP COLUMN "linked_by_id",
  DROP COLUMN "source_ref",
  DROP COLUMN "source_contributors",
  DROP COLUMN "sync_state",
  DROP COLUMN "last_viewed_at",
  DROP COLUMN "deletion_notices",
  DROP COLUMN "deletion_notice_at",
  DROP COLUMN "master_id",
  DROP COLUMN "template_design",
  DROP COLUMN "custom_colors";
--> statement-breakpoint
ALTER TABLE "mail_accounts"
  DROP COLUMN "refresh_token",
  DROP COLUMN "ai_reads",
  DROP COLUMN "html_read";
--> statement-breakpoint
ALTER TABLE "mail_messages"
  DROP COLUMN "chat_message_id";
--> statement-breakpoint
ALTER TABLE "media"
  DROP COLUMN "peaks",
  DROP COLUMN "transcript_status";
--> statement-breakpoint
ALTER TABLE "revisions"
  DROP COLUMN "slide_width_emu",
  DROP COLUMN "slide_height_emu",
  DROP COLUMN "source_change_token",
  DROP COLUMN "trigger",
  DROP COLUMN "content_sha256",
  DROP COLUMN "file_author",
  DROP COLUMN "diff",
  DROP COLUMN "summary",
  DROP COLUMN "office_failure",
  DROP COLUMN "pdf_renderer",
  DROP COLUMN "import_attempts",
  DROP COLUMN "fingerprint_version",
  DROP COLUMN "files_deleted_at",
  DROP COLUMN "reserved_bytes",
  DROP COLUMN "edit_seq",
  DROP COLUMN "saved_seq";
--> statement-breakpoint
ALTER TABLE "slide_versions"
  DROP COLUMN "variant_of",
  DROP COLUMN "transition",
  DROP COLUMN "guides",
  DROP COLUMN "render_hash",
  DROP COLUMN "content_hash",
  DROP COLUMN "creation_id",
  DROP COLUMN "source_slide_id",
  DROP COLUMN "renderer",
  DROP COLUMN "files_deleted";
--> statement-breakpoint
ALTER TABLE "slides"
  DROP COLUMN "page_id";
--> statement-breakpoint
ALTER TABLE "users"
  DROP COLUMN "call_voice",
  DROP COLUMN "companion";
--> statement-breakpoint
ALTER TABLE "workspaces"
  DROP COLUMN "slug",
  DROP COLUMN "plan",
  DROP COLUMN "billing_owner_id",
  DROP COLUMN "billing_transfer_to_id",
  DROP COLUMN "billing_transfer_at",
  DROP COLUMN "stripe_customer_id",
  DROP COLUMN "stripe_subscription_id",
  DROP COLUMN "subscription_status",
  DROP COLUMN "current_period_end",
  DROP COLUMN "cancel_at_period_end",
  DROP COLUMN "downgrade_at",
  DROP COLUMN "downgrade_reason",
  DROP COLUMN "downgrade_notices",
  DROP COLUMN "plan_granted_at",
  DROP COLUMN "ai_api_key",
  DROP COLUMN "ai_key_hint",
  DROP COLUMN "ai_key_set_by_id",
  DROP COLUMN "ai_key_set_by_name",
  DROP COLUMN "ai_key_set_at",
  DROP COLUMN "ai_key_error",
  DROP COLUMN "ai_name",
  DROP COLUMN "call_notes",
  DROP COLUMN "call_model",
  DROP COLUMN "integration_models";
