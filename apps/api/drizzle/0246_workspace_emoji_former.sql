-- An own emoji's names before it was named anew: messages written with them still show it.
ALTER TABLE "workspace_emoji" ADD COLUMN "former" jsonb DEFAULT '[]'::jsonb NOT NULL;