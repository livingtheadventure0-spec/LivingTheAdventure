-- Water / land / air groups used by the website's adventure filter.
-- Run this on the database BEFORE deploying the backend that reads the column.
-- Safe to run more than once; the column is nullable so existing events remain valid.
ALTER TABLE events
    ADD COLUMN IF NOT EXISTS activity_types VARCHAR[];
