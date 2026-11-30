function displayValue(value) {
  return value ?? 'Not extracted';
}

function InvoiceDetails({ details, onReviewDecision, decisionStatus }) {
  if (!details) {
    return (
      <section className="panel invoice-details">
        <h2>Invoice details</h2>
        <p>Select an uploaded invoice to see its extracted information.</p>
      </section>
    );
  }

  const { invoice, lineItems, reviewMessages } = details;
  // The API returns messages newest first. A later extraction failure creates an
  // extraction_error message, so an older not-invoice result must not control this view.
  const latestExtractionMessage = reviewMessages.find((message) => message.check_type.startsWith('extraction_'));
  const isNotInvoice = latestExtractionMessage?.check_type === 'extraction_document_type';
  const isPendingReview = invoice.status === 'pending_review';
  const statusClass = isPendingReview ? 'status-pending' : `status-${invoice.status}`;

  return (
    <section className="panel invoice-details" aria-labelledby="invoice-details-title">
      <div className="panel-heading">
        <div>
          <h2 id="invoice-details-title">Invoice details</h2>
          <p>AI extracted — not verified. Final approval remains with a clerk.</p>
        </div>
        <span className={`status-badge ${statusClass}`}>{invoice.status}</span>
      </div>

      {isNotInvoice ? (
        <p className="workspace-message" role="status">
          This document was identified as not being an invoice. Previously saved invoice details are preserved safely, but are hidden because they do not describe this extraction.
        </p>
      ) : (
        <>
          <dl className="details-grid">
            <div><dt>Vendor</dt><dd>{displayValue(invoice.vendor_name)}</dd></div>
            <div><dt>Invoice number</dt><dd>{displayValue(invoice.invoice_number)}</dd></div>
            <div><dt>Invoice date</dt><dd>{displayValue(invoice.invoice_date)}</dd></div>
            <div><dt>Due date</dt><dd>{displayValue(invoice.due_date)}</dd></div>
            <div><dt>Currency</dt><dd>{displayValue(invoice.currency)}</dd></div>
            <div><dt>Subtotal</dt><dd>{displayValue(invoice.subtotal)}</dd></div>
            <div><dt>Tax</dt><dd>{displayValue(invoice.tax)}</dd></div>
            <div><dt>Grand total</dt><dd>{displayValue(invoice.total)}</dd></div>
          </dl>

          <h3>Line items</h3>
          {lineItems.length === 0 ? (
            <p className="empty-copy">No line items have been extracted yet.</p>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead><tr><th>Description</th><th>Quantity</th><th>Unit price</th><th>Line total</th></tr></thead>
                <tbody>
                  {lineItems.map((item) => (
                    <tr key={item.id}>
                      <td>{displayValue(item.description)}</td>
                      <td>{displayValue(item.quantity)}</td>
                      <td>{displayValue(item.unit_price)}</td>
                      <td>{displayValue(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {isPendingReview ? (
        <div className="review-actions">
          {/* Only a clerk can make a final decision, and only while the invoice is pending review. */}
          <button
            type="button"
            className="review-approve-button"
            onClick={() => onReviewDecision('approved')}
            disabled={Boolean(decisionStatus)}
          >
            {decisionStatus === 'approved' ? 'Approving...' : 'Approve'}
          </button>
          <button
            type="button"
            className="review-reject-button"
            onClick={() => onReviewDecision('rejected')}
            disabled={Boolean(decisionStatus)}
          >
            {decisionStatus === 'rejected' ? 'Rejecting...' : 'Reject'}
          </button>
        </div>
      ) : null}

      <h3>Review messages</h3>
      {reviewMessages.length === 0 ? (
        <p className="empty-copy">No extraction warnings have been recorded.</p>
      ) : (
        <ul className="review-messages">
          {reviewMessages.map((message) => <li key={message.id}>{message.message}</li>)}
        </ul>
      )}
    </section>
  );
}

export default InvoiceDetails;
