-- As 0233, for the conversations: an AI or a mail wrote the message, whoever's name it carries –
-- its addresses stay plain links (`services/plain-links.ts`).
ALTER TABLE "chat_messages" ADD COLUMN "plain_links" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_scheduled" ADD COLUMN "plain_links" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- What is known to be one: an agent's (kept so when the agent is deleted), the AI's, a mail.
UPDATE "chat_messages" SET "plain_links" = true WHERE "agent_id" IS NOT NULL OR "ai" OR "mail" IS NOT NULL;
