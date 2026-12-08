-- Explicitly track demo/test records that an authorized school director may purge.
-- No business records are automatically classified or deleted by this migration.
CREATE TABLE IF NOT EXISTS demo_data_registry (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  label TEXT NOT NULL,
  registered_by_user_id TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_demo_data_registry_record UNIQUE (organization_id, table_name, record_id),
  CONSTRAINT ck_demo_data_registry_table CHECK (
    table_name IN (
      'admissions',
      'library_books',
      'transport_vehicles',
      'transport_routes',
      'canteen_menus',
      'inventory_items',
      'maintenance_tickets'
    )
  )
);
CREATE INDEX IF NOT EXISTS idx_demo_data_registry_org
  ON demo_data_registry (organization_id, created_at DESC);
