-- 0008 Fix: Supabase keeps pgcrypto in the "extensions" schema, so share codes failed to
-- generate when a listing was created through the API (search path without "extensions").
alter function app.new_share_code() set search_path = public, extensions;
