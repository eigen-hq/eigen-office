-- PowerPoint is out (the user 2026-12-02: „pptx kann weg“). Its decks go – every deck with a
-- .pptx and no file Slider still reads (.odp, .pdf), trashed ones too – as deleting one in the app
-- does: its invites (a deck invite left without its deck would read as one to the whole workspace)
-- and its file in Cloud first. Their blobs stay behind in storage, where SQL cannot reach them;
-- nothing points at them.
DELETE FROM "workspace_invites" WHERE "deck_id" IN (
  SELECT "r"."deck_id" FROM "revisions" "r" WHERE "r"."pptx_key" LIKE '%.pptx'
    AND NOT EXISTS (SELECT 1 FROM "revisions" "o" WHERE "o"."deck_id" = "r"."deck_id"
      AND ("o"."pptx_key" LIKE '%.odp' OR "o"."pptx_key" LIKE '%.pdf'))
);--> statement-breakpoint
DELETE FROM "cloud_nodes" WHERE "id" IN (
  SELECT "cloud_node_id" FROM "decks" WHERE "cloud_node_id" IS NOT NULL AND "id" IN (
    SELECT "r"."deck_id" FROM "revisions" "r" WHERE "r"."pptx_key" LIKE '%.pptx'
      AND NOT EXISTS (SELECT 1 FROM "revisions" "o" WHERE "o"."deck_id" = "r"."deck_id"
        AND ("o"."pptx_key" LIKE '%.odp' OR "o"."pptx_key" LIKE '%.pdf'))
  )
);--> statement-breakpoint
DELETE FROM "decks" WHERE "id" IN (
  SELECT "r"."deck_id" FROM "revisions" "r" WHERE "r"."pptx_key" LIKE '%.pptx'
    AND NOT EXISTS (SELECT 1 FROM "revisions" "o" WHERE "o"."deck_id" = "r"."deck_id"
      AND ("o"."pptx_key" LIKE '%.odp' OR "o"."pptx_key" LIKE '%.pdf'))
);--> statement-breakpoint
-- Comments a PowerPoint file brought (their replies with them), and the designs read from one.
DELETE FROM "comments" WHERE "source" = 'pptx';--> statement-breakpoint
DELETE FROM "workspace_masters" WHERE "format" = 'pptx';--> statement-breakpoint
DROP TABLE "deleted_pptx_comments";--> statement-breakpoint
ALTER TABLE "slide_versions" DROP COLUMN "pptx_sld_id";--> statement-breakpoint
ALTER TABLE "revisions" RENAME COLUMN "pptx_key" TO "file_key";
