-- Messaging group profile and membership roles.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS created_by text;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS member_role text NOT NULL DEFAULT 'MEMBER';

UPDATE conversations c
SET created_by = (
  SELECT cm.user_id
  FROM conversation_members cm
  WHERE cm.conversation_id = c.id
  ORDER BY cm.joined_at ASC, cm.id ASC
  LIMIT 1
)
WHERE c.is_group = true AND c.created_by IS NULL;

UPDATE conversation_members cm
SET member_role = 'ADMIN'
FROM conversations c
WHERE c.id = cm.conversation_id
  AND c.is_group = true
  AND c.created_by = cm.user_id;
