-- Security advisor: pin the search path of the reset keep-list helper (0074). No behaviour change.
alter function app.reset_keep_tables() set search_path = '';
