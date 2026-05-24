ALTER TABLE app_settings
ADD COLUMN IF NOT EXISTS session_max_age_minutes INTEGER,
ADD COLUMN IF NOT EXISTS session_update_age_minutes INTEGER;
