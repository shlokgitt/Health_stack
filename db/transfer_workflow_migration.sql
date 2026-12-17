ALTER TABLE transfer
    ADD COLUMN IF NOT EXISTS batch_no VARCHAR(40),
    ADD COLUMN IF NOT EXISTS proposal_reason TEXT,
    ADD COLUMN IF NOT EXISTS projected_waste_avoided INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS inventory_applied_at TIMESTAMPTZ;

ALTER TABLE transfer
    ALTER COLUMN status SET DEFAULT 'proposed';

UPDATE transfer
SET status = 'proposed'
WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_transfer_status
    ON transfer(status);
