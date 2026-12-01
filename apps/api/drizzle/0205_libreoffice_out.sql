-- LibreOffice is gone (P7b): its slide pictures count as nothing better tried yet – the backfill draws them again with the server Chrome – and the PDFs it made as a PDF's pages.
UPDATE "slide_versions" SET "renderer" = NULL WHERE "renderer" = 'libreoffice';--> statement-breakpoint
UPDATE "revisions" SET "pdf_renderer" = NULL WHERE "pdf_renderer" = 'libreoffice';
