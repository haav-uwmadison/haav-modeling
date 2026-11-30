-- Saved setups for sim.haav.build. The API creates this on first use; kept here for reference and manual setup.
CREATE TABLE IF NOT EXISTS setups (
  id serial PRIMARY KEY,
  name text UNIQUE NOT NULL,
  data jsonb NOT NULL,          -- { motor: {v, motorIdx}, shaft: {v, unit}, hull: {v} }
  site_version text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
