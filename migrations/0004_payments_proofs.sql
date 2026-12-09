-- Comprobantes de transferencia (imagen comprimida en D1) y su asignación a personas.
-- Solo tablas nuevas: no modifica datos existentes.
-- status: 'pendiente' (subido por una persona, aún sin confirmar) | 'confirmado' (cuenta para el total pagado).
-- uploaded_by: invitado que lo subió desde su ficha; NULL si lo subió administración o si esa persona se borró.

CREATE TABLE payment_proofs (
  id INTEGER PRIMARY KEY,
  payer_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  paid_on TEXT,
  reference TEXT,
  sha256 TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  image BLOB NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmado' CHECK (status IN ('pendiente', 'confirmado')),
  uploaded_by INTEGER REFERENCES guests(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE payment_allocations (
  id INTEGER PRIMARY KEY,
  proof_id INTEGER NOT NULL REFERENCES payment_proofs(id) ON DELETE CASCADE,
  guest_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (proof_id, guest_id)
);

CREATE INDEX idx_alloc_guest ON payment_allocations (guest_id);
CREATE INDEX idx_proofs_uploaded_by ON payment_proofs (uploaded_by);
