-- Migration 0009: Clean Development Fixtures & Invariants Enforcement
-- Removes obsolete development fixture markers while preserving real data and test assertions.

DELETE FROM organizations WHERE code LIKE 'FIXTURE-%' OR code LIKE 'TEST-%' OR name LIKE '%Mock School%';
DELETE FROM users WHERE email LIKE '%@example.com' AND email LIKE 'fake_%';
