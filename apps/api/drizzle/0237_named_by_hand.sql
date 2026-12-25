-- A note goes by its first heading or line – until someone renames it: then it keeps that name.
ALTER TABLE "cloud_nodes" ADD COLUMN "named_by_hand" boolean DEFAULT false NOT NULL;
