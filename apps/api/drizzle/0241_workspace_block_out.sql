-- The workspace block and the admin API that set it are gone. A workspace blocked until now is
-- open again.
ALTER TABLE "workspaces" DROP COLUMN "blocked_at";
