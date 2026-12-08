ALTER TABLE business.drafts ADD COLUMN saved_at timestamptz;

UPDATE business.drafts AS draft
SET saved_at = history.saved_at
FROM (
  SELECT after_key->>'id' AS id, max(occurred_at) AS saved_at
  FROM audit.change_event
  WHERE relation = 'business.drafts' AND operation IN ('INSERT', 'UPDATE')
    AND after_values ? 'revision'
    AND COALESCE(before_values->>'revision', '') <> after_values->>'revision'
  GROUP BY after_key->>'id'
) AS history
WHERE draft.id = history.id;

ALTER TABLE business.drafts ALTER COLUMN saved_at SET DEFAULT now();
