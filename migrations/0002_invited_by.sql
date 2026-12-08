ALTER TABLE guests ADD COLUMN invited_by INTEGER REFERENCES guests(id);

CREATE INDEX idx_guests_invited_by ON guests (invited_by);
