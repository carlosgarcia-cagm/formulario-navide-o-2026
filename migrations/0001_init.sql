CREATE TABLE guests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alias TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  email TEXT,
  phone TEXT,
  protein_vote TEXT NOT NULL,
  dessert_vote TEXT NOT NULL,
  rice TEXT NOT NULL,
  salad TEXT NOT NULL,
  edit_token TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_guests_created_at ON guests (created_at);
