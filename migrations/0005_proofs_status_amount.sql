-- Los comprobantes subidos por invitados llegan sin monto (amount_cents NULL): administración completa los datos.
-- Estados: 'pendiente' | 'confirmado' | 'rechazado'. SQLite no permite cambiar un CHECK con ALTER TABLE,
-- así que las dos tablas se reconstruyen copiando todas las filas (no se pierde ningún comprobante ni asignación).

CREATE TABLE payment_proofs_v2 (
  id INTEGER PRIMARY KEY,
  payer_name TEXT NOT NULL,
  amount_cents INTEGER CHECK (amount_cents IS NULL OR amount_cents > 0),
  paid_on TEXT,
  reference TEXT,
  sha256 TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  image BLOB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'confirmado', 'rechazado')),
  uploaded_by INTEGER REFERENCES guests(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO payment_proofs_v2 (id, payer_name, amount_cents, paid_on, reference, sha256, mime, image, status, uploaded_by, created_at)
  SELECT id, payer_name, amount_cents, paid_on, reference, sha256, mime, image, status, uploaded_by, created_at FROM payment_proofs;

CREATE TABLE payment_allocations_v2 (
  id INTEGER PRIMARY KEY,
  proof_id INTEGER NOT NULL REFERENCES payment_proofs_v2(id) ON DELETE CASCADE,
  guest_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (proof_id, guest_id)
);

INSERT INTO payment_allocations_v2 (id, proof_id, guest_id, amount_cents, created_at)
  SELECT id, proof_id, guest_id, amount_cents, created_at FROM payment_allocations;

DROP TABLE payment_allocations;
DROP TABLE payment_proofs;

ALTER TABLE payment_proofs_v2 RENAME TO payment_proofs;
ALTER TABLE payment_allocations_v2 RENAME TO payment_allocations;

CREATE INDEX idx_alloc_guest ON payment_allocations (guest_id);
CREATE INDEX idx_proofs_uploaded_by ON payment_proofs (uploaded_by);
