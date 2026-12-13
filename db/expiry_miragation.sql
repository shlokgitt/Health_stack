CREATE TABLE IF NOT EXISTS inventory_batch (
    batch_id SERIAL PRIMARY KEY,
    phc_id VARCHAR(10) NOT NULL REFERENCES phc(phc_id),
    medicine_id VARCHAR(10) NOT NULL REFERENCES medicine(medicine_id),
    batch_no VARCHAR(40) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity >= 0),
    received_date DATE,
    expiry_date DATE NOT NULL,
    UNIQUE (phc_id, medicine_id, batch_no)
);
CREATE INDEX IF NOT EXISTS idx_batch_phc_med ON inventory_batch(phc_id, medicine_id);
CREATE INDEX IF NOT EXISTS idx_batch_expiry ON inventory_batch(expiry_date);