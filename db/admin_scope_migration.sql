-- Add optional jurisdiction scope columns for district and state administrators.
ALTER TABLE app_user
    ADD COLUMN IF NOT EXISTS assigned_state VARCHAR(100),
    ADD COLUMN IF NOT EXISTS assigned_district VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_app_user_scope
    ON app_user(role, assigned_state, assigned_district);
