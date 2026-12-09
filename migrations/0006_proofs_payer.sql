-- Persona a la que corresponde un comprobante subido desde su ⋮ en administración (aunque aún no tenga monto ni asignación).
-- Nullable: los comprobantes anteriores no cambian. Si la persona se borra, el comprobante queda sin persona (SET NULL).
ALTER TABLE payment_proofs ADD COLUMN payer_guest_id INTEGER REFERENCES guests(id) ON DELETE SET NULL;

CREATE INDEX idx_proofs_payer_guest ON payment_proofs (payer_guest_id);
