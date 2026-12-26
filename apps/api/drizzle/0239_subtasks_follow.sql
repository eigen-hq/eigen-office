-- A sub-task has what its to-do has unless it says otherwise (`followsParent`, `@slider/shared`):
-- those from before take over what they leave empty. Its project stays; a milestone only of the
-- same project.
UPDATE "todos" AS "sub" SET
  "assignee_id" = coalesce("sub"."assignee_id", "above"."assignee_id"),
  "assignee_agent_id" = coalesce("sub"."assignee_agent_id", "above"."assignee_agent_id"),
  "priority" = CASE WHEN "sub"."priority" = 0 THEN "above"."priority" ELSE "sub"."priority" END,
  "start_on" = coalesce("sub"."start_on", "above"."start_on"),
  "due_on" = coalesce("sub"."due_on", "above"."due_on"),
  "milestone_id" = CASE
    WHEN "sub"."project_id" IS NOT DISTINCT FROM "above"."project_id"
    THEN coalesce("sub"."milestone_id", "above"."milestone_id")
    ELSE "sub"."milestone_id"
  END
FROM "todos" AS "above"
WHERE "sub"."parent_id" = "above"."id";
