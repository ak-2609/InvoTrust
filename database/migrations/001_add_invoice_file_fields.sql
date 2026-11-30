-- Add file metadata for locally uploaded invoice PDFs.
-- Run this file while connected to the invotrust database.

ALTER TABLE invoices
  ADD COLUMN original_filename VARCHAR(255),
  ADD COLUMN stored_filename VARCHAR(255),
  ADD COLUMN file_path VARCHAR(500),
  ADD COLUMN file_size_bytes BIGINT;
