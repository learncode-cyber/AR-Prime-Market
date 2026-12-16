-- Removes the cron job "daily-image-optimization" from the live database.
-- Its URL is the literal placeholder 'https://YOUR_SUPABASE_URL/functions/v1/image-optimize', so it has
-- never succeeded. No migration in this repository creates it, and no image-optimize edge function exists.
-- Run once in the Supabase SQL editor.
SELECT cron.unschedule('daily-image-optimization');
