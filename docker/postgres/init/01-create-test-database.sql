-- Runs once, when the database volume is first created. Integration tests use this
-- separate database (each test run in its own schema) so they never touch real data.
CREATE DATABASE tracker_test OWNER tracker;
