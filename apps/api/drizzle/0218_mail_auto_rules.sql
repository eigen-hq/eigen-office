CREATE TABLE "mail_auto_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"action" text NOT NULL,
	"match" text NOT NULL,
	"value" text NOT NULL,
	"text" text NOT NULL,
	"to" text NOT NULL,
	"on" boolean DEFAULT true NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"on_since" timestamp with time zone DEFAULT now() NOT NULL,
	"replied" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mail_auto_rules" ADD CONSTRAINT "mail_auto_rules_account_id_mail_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."mail_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_auto_rules_account_idx" ON "mail_auto_rules" USING btree ("account_id");
