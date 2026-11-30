-- InvoTrust database schema
-- Run this file while connected to the invotrust database.

CREATE TABLE invoices (
  id BIGSERIAL PRIMARY KEY,
  vendor_name VARCHAR(255),
  invoice_number VARCHAR(100),
  invoice_date DATE,
  due_date DATE,
  subtotal NUMERIC(12, 2),
  tax NUMERIC(12, 2),
  total NUMERIC(12, 2),
  currency CHAR(3),
  status VARCHAR(50) NOT NULL DEFAULT 'pending_review',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- invoice_number is intentionally not unique.
-- Possible duplicate invoices must be stored and flagged for human review.

CREATE TABLE invoice_items (
  id BIGSERIAL PRIMARY KEY,
  invoice_id BIGINT NOT NULL REFERENCES invoices(id),
  description TEXT,
  quantity NUMERIC(12, 2),
  unit_price NUMERIC(12, 2),
  line_total NUMERIC(12, 2)
);

CREATE TABLE verification_results (
  id BIGSERIAL PRIMARY KEY,
  invoice_id BIGINT NOT NULL REFERENCES invoices(id),
  check_type VARCHAR(100) NOT NULL,
  severity VARCHAR(50) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
