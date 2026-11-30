# InvoTrust – Verification Log

I manually checked the extracted invoice details against the original PDF documents to verify their accuracy. I also checked whether the warnings displayed by InvoTrust matched the issues in each document.

## Test 1: Clean Invoice

**File:** Clean invoice PDF

**Expected result:** All invoice details should be extracted correctly without warnings.

**Actual result:**
- Extracted invoice values matched the original PDF.
- No extraction warnings were recorded.

**Result:** Successful.

## Test 2: Invoice with USD Currency

**File:** USD invoice PDF

**Expected result:** The system should correctly identify USD as the currency and extract all invoice details and amounts accurately.

**Actual result:**
- The extracted currency matched the original PDF (USD).
- Extracted invoice values matched the original PDF.
- No extraction warnings were recorded.

**Result:** Successful.

## Test 3: Scanned Invoice and Duplicate

**File:** Scanned duplicate invoice PDF

**Expected result:**
- Extract invoice details, including all line items.
- Identify the invoice as a possible duplicate.

**Actual result:**
- Extracted invoice values matched the original PDF.
- The application correctly detected the possible duplicate and displayed this warning:

> Possible duplicate invoice: this invoice matches a previously uploaded invoice (Clean invoice.pdf, Larkfield Stationers, invoice INV-2026-0142, dated 2026-09-18). Please check the existing invoice before proceeding.

**Result:** Successful.

## Test 4: Wrong Total Invoice

**File:** Wrong total invoice PDF

**Expected result:** Extract invoice details and identify the incorrect grand total.

**Actual result:**
- Extracted invoice values matched the original PDF.
- The application displayed this warning:

> Subtotal plus tax equals 47200.00, but the extracted grand total is 50000.00.

**Result:** Successful. The incorrect total was flagged.

## Test 5: Non-Invoice Document

**File:** Non-invoice PDF

**Expected result:** Identify that the uploaded document is not an invoice.

**Actual result:**

The application displayed:

> This document was not identified as an invoice and needs human review.

**Result:** Successful.

## Test 6: Invoice with Missing Details

**File:** Missing details invoice PDF

**Expected result:** Identify missing or unreadable invoice information.

**Actual result:**
- Two extracted line items had missing or unreadable values.
- Grand total was missing or unreadable.

**Result:** Successful. Missing information was flagged for human review.

## Summary

The tests showed that InvoTrust can extract invoice information, detect possible duplicates, identify incorrect totals, and flag missing information.