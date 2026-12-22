UPDATE "sender_reactions" SET "kind" = CASE "kind" WHEN 'up' THEN '👍' WHEN 'down' THEN '👎' ELSE '🤷' END WHERE "kind" IN ('up', 'down', 'neutral');
