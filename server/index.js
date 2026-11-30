const express = require('express');
const fs = require('fs/promises');
const path = require('path');
const multer = require('multer');
const pool = require('./db');
const upload = require('./upload');
const { PdfExtractionError, renderInvoicePages } = require('./pdfService');
const { GroqExtractionError, extractInvoiceFromImages } = require('./groqService');
const {
  ExtractionDataError,
  normalizeExtraction,
  saveExtraction,
  saveExtractionFailure,
} = require('./extractionService');

const app = express();
const port = process.env.PORT || 5000;

app.use(express.json());

// Lightweight checks used to confirm that the API and database are available locally.
app.get('/api/health', (request, response) => {
  response.json({
    status: 'ok',
    message: 'InvoTrust API is healthy.',
  });
});

app.get('/api/db-health', async (request, response) => {
  try {
    await pool.query('SELECT 1');

    response.json({
      status: 'ok',
      message: 'PostgreSQL is reachable.',
    });
  } catch (error) {
    console.error('Database health check failed:', error.message);

    response.status(503).json({
      status: 'unavailable',
      message: 'PostgreSQL could not be reached.',
    });
  }
});

app.post('/api/invoices/upload', upload.single('invoice'), async (request, response) => {
  if (!request.file) {
    response.status(400).json({
      message: 'Choose a PDF invoice to upload.',
    });
    return;
  }

  try {
    // Store a relative path so local file storage can move with the project folder.
    const filePath = path.posix.join('uploads', request.file.filename);
    const insertQuery = `
      INSERT INTO invoices (
        original_filename,
        stored_filename,
        file_path,
        file_size_bytes,
        status
      )
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, original_filename, status, created_at;
    `;
    const values = [
      request.file.originalname,
      request.file.filename,
      filePath,
      request.file.size,
      'pending_review',
    ];
    const result = await pool.query(insertQuery, values);
    const invoice = result.rows[0];

    response.status(201).json({
      message: 'Invoice PDF uploaded and queued for review.',
      invoice: {
        id: invoice.id,
        originalFilename: invoice.original_filename,
        status: invoice.status,
        createdAt: invoice.created_at,
      },
    });
  } catch (error) {
    console.error('Invoice upload database insert failed:', error.message);

    try {
      // Do not leave a file behind when its matching database record could not be created.
      await fs.unlink(request.file.path);
    } catch (cleanupError) {
      console.error('Uploaded file cleanup failed:', cleanupError.message);
    }

    response.status(500).json({
      message: 'The invoice could not be saved. Please try again.',
    });
  }
});

app.get('/api/invoices', async (request, response) => {
  try {
    // The list intentionally excludes internal storage paths and generated filenames.
    const result = await pool.query(
      `SELECT id, original_filename, vendor_name, invoice_number, invoice_date, total, currency, status, created_at
       FROM invoices
       ORDER BY created_at DESC`,
    );
    response.json({ invoices: result.rows });
  } catch (error) {
    console.error('Invoice list failed:', error.message);
    response.status(500).json({ message: 'Invoices could not be loaded.' });
  }
});

app.get('/api/invoices/:id', async (request, response) => {
  const invoiceId = Number(request.params.id);

  if (!Number.isSafeInteger(invoiceId) || invoiceId < 1) {
    response.status(400).json({ message: 'Invoice ID must be a positive number.' });
    return;
  }

  try {
    const invoiceResult = await pool.query(
      `SELECT id, original_filename, vendor_name, invoice_number, invoice_date, due_date,
              subtotal, tax, total, currency, status, created_at
       FROM invoices
       WHERE id = $1`,
      [invoiceId],
    );

    if (invoiceResult.rowCount === 0) {
      response.status(404).json({ message: 'Invoice not found.' });
      return;
    }

    // Line items and review messages are independent reads, so load them at the same time.
    const [itemsResult, messagesResult] = await Promise.all([
      pool.query('SELECT id, description, quantity, unit_price, line_total FROM invoice_items WHERE invoice_id = $1 ORDER BY id', [invoiceId]),
      pool.query('SELECT id, check_type, severity, message, created_at FROM verification_results WHERE invoice_id = $1 ORDER BY created_at DESC', [invoiceId]),
    ]);

    response.json({
      invoice: invoiceResult.rows[0],
      lineItems: itemsResult.rows,
      reviewMessages: messagesResult.rows,
    });
  } catch (error) {
    console.error('Invoice detail load failed:', error.message);
    response.status(500).json({ message: 'Invoice details could not be loaded.' });
  }
});

app.patch('/api/invoices/:id/status', async (request, response) => {
  const invoiceId = Number(request.params.id);
  const requestedStatus = request.body?.status;

  if (!Number.isSafeInteger(invoiceId) || invoiceId < 1) {
    response.status(400).json({ message: 'Invoice ID must be a positive number.' });
    return;
  }

  if (!['pending_review', 'approved', 'rejected'].includes(requestedStatus)) {
    response.status(400).json({ message: 'Status must be pending_review, approved, or rejected.' });
    return;
  }

  try {
    const existingInvoice = await pool.query('SELECT id, status FROM invoices WHERE id = $1', [invoiceId]);

    if (existingInvoice.rowCount === 0) {
      response.status(404).json({ message: 'Invoice not found.' });
      return;
    }

    // A clerk can make a pending decision or reopen a final decision, but not skip between finals.
    const currentStatus = existingInvoice.rows[0].status;
    const isReopening = requestedStatus === 'pending_review';

    if (isReopening && currentStatus === 'pending_review') {
      response.status(409).json({ message: 'This invoice is already pending review.' });
      return;
    }

    if (!isReopening && currentStatus !== 'pending_review') {
      response.status(409).json({ message: 'This invoice already has a final review status.' });
      return;
    }

    // Include the current status in the update to avoid overwriting a simultaneous decision.
    const updateResult = await pool.query(
      `UPDATE invoices
       SET status = $1
       WHERE id = $2 AND status = $3
       RETURNING id, status`,
      [requestedStatus, invoiceId, currentStatus],
    );

    if (updateResult.rowCount === 0) {
      response.status(409).json({ message: 'The invoice status changed before this request could be completed.' });
      return;
    }

    response.json({ invoice: updateResult.rows[0] });
  } catch (error) {
    console.error('Invoice status update failed:', error.message);
    response.status(500).json({ message: 'Invoice status could not be updated.' });
  }
});

app.delete('/api/invoices/:id', async (request, response) => {
  const invoiceId = Number(request.params.id);

  if (!Number.isSafeInteger(invoiceId) || invoiceId < 1) {
    response.status(400).json({ message: 'Invoice ID must be a positive number.' });
    return;
  }

  let client;
  let storedFilename = null;

  try {
    client = await pool.connect();
    // Delete related rows and the invoice as one database operation.
    await client.query('BEGIN');
    const invoiceResult = await client.query(
      'SELECT id, status, stored_filename FROM invoices WHERE id = $1 FOR UPDATE',
      [invoiceId],
    );

    if (invoiceResult.rowCount === 0) {
      await client.query('ROLLBACK');
      response.status(404).json({ message: 'Invoice not found.' });
      return;
    }

    if (invoiceResult.rows[0].status !== 'pending_review') {
      await client.query('ROLLBACK');
      response.status(409).json({ message: 'Only invoices pending review can be deleted.' });
      return;
    }

    storedFilename = invoiceResult.rows[0].stored_filename;
    await client.query('DELETE FROM invoice_items WHERE invoice_id = $1', [invoiceId]);
    await client.query('DELETE FROM verification_results WHERE invoice_id = $1', [invoiceId]);
    await client.query('DELETE FROM invoices WHERE id = $1', [invoiceId]);
    await client.query('COMMIT');

    if (storedFilename) {
      // File deletion happens after commit. A missing file must not undo a valid database cleanup.
      const uploadsDirectory = path.join(__dirname, '..', 'uploads');
      const filePath = path.join(uploadsDirectory, path.basename(storedFilename));

      try {
        await fs.unlink(filePath);
      } catch (error) {
        if (error.code !== 'ENOENT') {
          console.error('Uploaded invoice file deletion failed:', error.message);
        }
      }
    }

    response.json({ message: 'Invoice deleted.' });
  } catch (error) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
    }
    console.error('Invoice deletion failed:', error.message);
    response.status(500).json({ message: 'Invoice could not be deleted.' });
  } finally {
    if (client) {
      client.release();
    }
  }
});

app.post('/api/invoices/:id/extract', async (request, response) => {
  const invoiceId = Number(request.params.id);

  if (!Number.isSafeInteger(invoiceId) || invoiceId < 1) {
    response.status(400).json({ message: 'Invoice ID must be a positive number.' });
    return;
  }

  let invoice;
  try {
    const invoiceResult = await pool.query('SELECT id, stored_filename, status FROM invoices WHERE id = $1', [invoiceId]);

    if (invoiceResult.rowCount === 0) {
      response.status(404).json({ message: 'Invoice not found.' });
      return;
    }

    invoice = invoiceResult.rows[0];

    // Finalized invoices are protected from a later AI run changing their extracted data.
    if (invoice.status !== 'pending_review') {
      response.status(409).json({ message: 'Finalized invoices cannot be extracted again.' });
      return;
    }

    const images = await renderInvoicePages(invoice.stored_filename);
    const rawExtraction = await extractInvoiceFromImages(images);
    // Validate the AI response before any invoice fields or line items are replaced.
    const extraction = normalizeExtraction(rawExtraction);

    await saveExtraction(invoiceId, extraction);

    response.json({
      message: extraction.documentType === 'invoice'
        ? 'Invoice details were extracted and remain pending human review.'
        : 'This document was not identified as an invoice and needs human review.',
      documentType: extraction.documentType,
    });
  } catch (error) {
    const message = error instanceof PdfExtractionError || error instanceof GroqExtractionError || error instanceof ExtractionDataError
      ? error.message
      : 'Invoice extraction could not be completed.';

    console.error('Invoice extraction failed:', error.message);

    try {
      if (invoice) {
        // A failed retry records its error while preserving the last successful extraction.
        await saveExtractionFailure(invoiceId, message);
      }
    } catch (saveError) {
      console.error('Extraction failure message could not be saved:', saveError.message);
    }

    const statusCode = error instanceof PdfExtractionError || error instanceof ExtractionDataError ? 400 : 502;
    response.status(statusCode).json({ message });
  }
});

const distDirectory = path.join(__dirname, '..', 'dist');

// In production, Express serves the Vite build after all API routes are registered.
app.use(express.static(distDirectory));
app.get('/{*splat}', (request, response) => {
  response.sendFile(path.join(distDirectory, 'index.html'));
});

app.use((error, request, response, next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    response.status(400).json({
      message: 'The PDF must be 10 MB or smaller.',
    });
    return;
  }

  if (error.message === 'Only PDF files are allowed.') {
    response.status(400).json({
      message: error.message,
    });
    return;
  }

  console.error('Unexpected API error:', error.message);
  response.status(500).json({
    message: 'An unexpected server error occurred.',
  });
});

app.listen(port, () => {
  console.log(`InvoTrust API is running at http://localhost:${port}`);
});
