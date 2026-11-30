const pool = require('./db');

class ExtractionDataError extends Error {}

function textOrNull(value) {
  // Missing or blank AI values remain null instead of becoming invented replacements.
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function decimalOrNull(value) {
  const text = textOrNull(value);

  if (!text || !/^-?\d+(\.\d+)?$/.test(text)) {
    return null;
  }

  return text;
}

function dateOrNull(value) {
  const text = textOrNull(value);

  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return null;
  }

  // Dates are stored as calendar strings, not timestamps, to avoid timezone shifts.
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : text;
}

function normalizeVendorNameForComparison(value) {
  return value.trim().toLowerCase();
}

function normalizeInvoiceNumberForComparison(value) {
  return value.trim().toLowerCase().replace(/[\s-]/g, '');
}

function decimalToCents(value) {
  if (typeof value !== 'string' || !/^-?\d+(\.\d+)?$/.test(value)) {
    return null;
  }

  // Integer cents avoid JavaScript floating-point rounding errors in money checks.
  const isNegative = value.startsWith('-');
  const [whole, fraction = ''] = (isNegative ? value.slice(1) : value).split('.');
  const centsText = `${fraction.slice(0, 2)}00`.slice(0, 2);
  let cents = (BigInt(whole) * 100n) + BigInt(centsText);

  if (fraction.length > 2 && fraction[2] >= '5') {
    cents += 1n;
  }

  return isNegative ? -cents : cents;
}

function formatCents(cents) {
  const isNegative = cents < 0n;
  const absoluteCents = isNegative ? -cents : cents;
  const whole = absoluteCents / 100n;
  const fraction = (absoluteCents % 100n).toString().padStart(2, '0');

  return `${isNegative ? '-' : ''}${whole}.${fraction}`;
}

function getMathematicalValidationMessages(extraction) {
  const messages = [];
  const subtotalCents = decimalToCents(extraction.subtotal);
  const grandTotalCents = decimalToCents(extraction.grandTotal);
  const taxCents = decimalToCents(extraction.tax);
  const lineItemTotals = extraction.lineItems.map((item) => decimalToCents(item.lineTotal));

  // Some invoices list tax-inclusive line totals, so accept a match with either subtotal or grand total.
  if ((subtotalCents !== null || grandTotalCents !== null)
    && lineItemTotals.length > 0 && lineItemTotals.every((total) => total !== null)) {
    const lineItemSum = lineItemTotals.reduce((sum, total) => sum + total, 0n);
    const matchesSubtotal = subtotalCents !== null
      && lineItemSum - subtotalCents <= 1n && subtotalCents - lineItemSum <= 1n;
    const matchesGrandTotal = grandTotalCents !== null
      && lineItemSum - grandTotalCents <= 1n && grandTotalCents - lineItemSum <= 1n;

    if (!matchesSubtotal && !matchesGrandTotal) {
      const comparisonAmounts = [
        subtotalCents !== null ? `subtotal ${formatCents(subtotalCents)}` : null,
        grandTotalCents !== null ? `grand total ${formatCents(grandTotalCents)}` : null,
      ].filter(Boolean).join(' or ');

      messages.push([
        'extraction_subtotal_mismatch',
        'warning',
        `Line-item totals add up to ${formatCents(lineItemSum)}, but do not match the extracted ${comparisonAmounts}.`,
      ]);
    }
  }

  // Do not treat a missing tax amount as zero; skip this check until all values are available.
  if (subtotalCents !== null && taxCents !== null && grandTotalCents !== null) {
    const expectedTotal = subtotalCents + taxCents;

    if (expectedTotal - grandTotalCents > 1n || grandTotalCents - expectedTotal > 1n) {
      messages.push([
        'extraction_total_mismatch',
        'warning',
        `Subtotal plus tax equals ${formatCents(expectedTotal)}, but the extracted grand total is ${formatCents(grandTotalCents)}.`,
      ]);
    }
  }

  return messages;
}

function normalizeExtraction(data) {
  // This is the boundary between AI output and application data. Only accepted shapes are saved.
  if (!data || typeof data !== 'object' || !['invoice', 'not_invoice'].includes(data.documentType)) {
    throw new ExtractionDataError('The AI response has an unexpected format.');
  }

  const lineItems = Array.isArray(data.lineItems) ? data.lineItems.map((item) => ({
    description: textOrNull(item?.description),
    quantity: decimalOrNull(item?.quantity),
    unitPrice: decimalOrNull(item?.unitPrice),
    lineTotal: decimalOrNull(item?.lineTotal),
  })).filter((item) => Object.values(item).some(Boolean)) : [];

  return {
    documentType: data.documentType,
    vendorName: textOrNull(data.vendorName),
    invoiceNumber: textOrNull(data.invoiceNumber),
    invoiceDate: dateOrNull(data.invoiceDate),
    dueDate: dateOrNull(data.dueDate),
    currency: /^[A-Za-z]{3}$/.test(textOrNull(data.currency) || '') ? data.currency.toUpperCase() : null,
    subtotal: decimalOrNull(data.subtotal),
    tax: decimalOrNull(data.tax),
    grandTotal: decimalOrNull(data.grandTotal),
    lineItems,
  };
}

function getExtractionMessages(extraction, duplicateInvoice) {
  const messages = [];

  if (extraction.documentType === 'not_invoice') {
    messages.push(['extraction_document_type', 'warning', 'This document was not identified as an invoice and needs human review.']);
    return messages;
  }

  if (!extraction.vendorName) {
    messages.push(['extraction_missing_vendor', 'warning', 'Vendor name is missing or unreadable.']);
  }

  if (!extraction.invoiceNumber) {
    messages.push(['extraction_missing_invoice_number', 'warning', 'Invoice number is missing or unreadable.']);
  }

  if (!extraction.invoiceDate) {
    messages.push(['extraction_missing_invoice_date', 'warning', 'Invoice date is missing, unreadable, or invalid.']);
  }

  if (!extraction.currency) {
    messages.push(['extraction_missing_currency', 'warning', 'Currency is missing or unreadable.']);
  }

  if (!extraction.grandTotal) {
    messages.push(['extraction_missing_grand_total', 'warning', 'Grand total is missing or unreadable.']);
  }

  // A partly read row is still useful to show, but it needs a clear human-review warning.
  const incompleteLineItems = extraction.lineItems.filter((item) => (
    !item.description || !item.quantity || !item.unitPrice || !item.lineTotal
  ));

  if (incompleteLineItems.length > 0) {
    messages.push([
      'extraction_incomplete_line_items',
      'warning',
      `${incompleteLineItems.length} extracted line item${incompleteLineItems.length === 1 ? '' : 's'} has missing or unreadable values.`,
    ]);
  }

  messages.push(...getMathematicalValidationMessages(extraction));

  if (duplicateInvoice) {
    const duplicateDetails = [
      duplicateInvoice.original_filename,
      duplicateInvoice.vendor_name,
      duplicateInvoice.invoice_number ? `invoice ${duplicateInvoice.invoice_number}` : null,
      duplicateInvoice.invoice_date ? `dated ${duplicateInvoice.invoice_date}` : null,
    ].filter(Boolean).join(', ');

    messages.push([
      'extraction_possible_duplicate',
      'warning',
      `Possible duplicate invoice: this invoice matches a previously uploaded invoice${duplicateDetails ? ` (${duplicateDetails})` : ''}. Please check the existing invoice before proceeding.`,
    ]);
  }

  return messages;
}

async function findPossibleDuplicate(client, invoiceId, extraction) {
  if (!extraction.vendorName || !extraction.invoiceNumber) {
    return null;
  }

  // Compare normalized values without changing the original supplier data saved for display.
  const result = await client.query(
    `SELECT original_filename, vendor_name, invoice_number, invoice_date
     FROM invoices
     WHERE id <> $1
       AND LOWER(TRIM(vendor_name)) = $2
       AND LOWER(REGEXP_REPLACE(TRIM(invoice_number), '[[:space:]-]', '', 'g')) = $3
     ORDER BY id
     LIMIT 1`,
    [
      invoiceId,
      normalizeVendorNameForComparison(extraction.vendorName),
      normalizeInvoiceNumberForComparison(extraction.invoiceNumber),
    ],
  );

  return result.rows[0] || null;
}

async function saveExtraction(invoiceId, extraction) {
  const client = await pool.connect();
  let duplicateInvoice = null;

  try {
    // Header fields, line items, and warnings must change together or not at all.
    await client.query('BEGIN');

    if (extraction.documentType === 'invoice') {
      // Extraction never changes the clerk's review status.
      await client.query(
        `UPDATE invoices
         SET vendor_name = $1, invoice_number = $2, invoice_date = $3, due_date = $4,
             subtotal = $5, tax = $6, total = $7, currency = $8
         WHERE id = $9`,
        [
          extraction.vendorName,
          extraction.invoiceNumber,
          extraction.invoiceDate,
          extraction.dueDate,
          extraction.subtotal,
          extraction.tax,
          extraction.grandTotal,
          extraction.currency,
          invoiceId,
        ],
      );

      duplicateInvoice = await findPossibleDuplicate(client, invoiceId, extraction);

      // Replace line items only after a complete, valid response has reached this transaction.
      await client.query('DELETE FROM invoice_items WHERE invoice_id = $1', [invoiceId]);

      for (const item of extraction.lineItems) {
        await client.query(
          `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, line_total)
           VALUES ($1, $2, $3, $4, $5)`,
          [invoiceId, item.description, item.quantity, item.unitPrice, item.lineTotal],
        );
      }
    }

    // Fresh extraction warnings replace old extraction warnings, preventing duplicates on re-extraction.
    await client.query("DELETE FROM verification_results WHERE invoice_id = $1 AND check_type LIKE 'extraction_%'", [invoiceId]);

    for (const [checkType, severity, message] of getExtractionMessages(extraction, duplicateInvoice)) {
      await client.query(
        'INSERT INTO verification_results (invoice_id, check_type, severity, message) VALUES ($1, $2, $3, $4)',
        [invoiceId, checkType, severity, message],
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function saveExtractionFailure(invoiceId, message) {
  // Keep the last successful extraction intact; only replace the failure notice.
  await pool.query("DELETE FROM verification_results WHERE invoice_id = $1 AND check_type = 'extraction_error'", [invoiceId]);
  await pool.query(
    'INSERT INTO verification_results (invoice_id, check_type, severity, message) VALUES ($1, $2, $3, $4)',
    [invoiceId, 'extraction_error', 'warning', message],
  );
}

module.exports = {
  ExtractionDataError,
  normalizeExtraction,
  saveExtraction,
  saveExtractionFailure,
};
