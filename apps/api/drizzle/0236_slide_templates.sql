-- „Als Vorlage verwenden“: a presentation marked so stands in „Bibliothek“ › „Folien“ beside the
-- template files (`.potx`, `.otp` …), for everyone who sees it.
ALTER TABLE "cloud_nodes" ADD COLUMN "template" boolean DEFAULT false NOT NULL;
