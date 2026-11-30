import { useEffect, useState } from 'react';
import InvoiceDetails from './InvoiceDetails';

// The API returns every invoice once; these filters only change what is visible in the list.
const invoiceFilters = [
  { label: 'All Invoices', value: 'all' },
  { label: 'Pending Review', value: 'pending_review' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected', value: 'rejected' }
];

function displayAmount(invoice) {
  if (invoice.total === null || invoice.total === undefined) {
    return 'Not extracted';
  }

  return `${invoice.currency ? `${invoice.currency} ` : ''}${invoice.total}`;
}

function InvoiceWorkspace({ refreshKey }) {
  const [invoices, setInvoices] = useState([]);
  const [selectedDetails, setSelectedDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState(null);
  const [decisionStatus, setDecisionStatus] = useState(null);
  const [actionInvoiceId, setActionInvoiceId] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');
  const [message, setMessage] = useState('');

  async function loadInvoices() {
    // The list endpoint supplies the data for all four status filters.
    const response = await fetch('/api/invoices');
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Invoices could not be loaded.');
    }

    setInvoices(data.invoices);
  }

  async function loadInvoiceDetails(invoiceId) {
    // Details include line items and review messages that are not needed in the summary table.
    const response = await fetch(`/api/invoices/${invoiceId}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Invoice details could not be loaded.');
    }

    setSelectedDetails(data);
  }

  useEffect(() => {
    loadInvoices()
      .catch((error) => setMessage(error.message))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  async function handleSelect(invoiceId) {
    try {
      setMessage('');
      await loadInvoiceDetails(invoiceId);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function handleExtract(invoiceId) {
    try {
      setProcessingId(invoiceId);
      setMessage('');
      const response = await fetch(`/api/invoices/${invoiceId}/extract`, { method: 'POST' });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Invoice extraction could not be completed.');
      }

      setMessage(data.message);
      // Reload both views because extraction can update header fields, line items, and warnings.
      await Promise.all([loadInvoices(), loadInvoiceDetails(invoiceId)]);
    } catch (error) {
      setMessage(error.message);
      await loadInvoiceDetails(invoiceId).catch(() => {});
    } finally {
      setProcessingId(null);
    }
  }

  async function updateInvoiceStatus(invoiceId, status) {
    try {
      setDecisionStatus(status);
      setActionInvoiceId(invoiceId);
      setMessage('');

      const response = await fetch(`/api/invoices/${invoiceId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'The review decision could not be saved.');
      }

      // Update the open detail card immediately when this is the invoice currently being viewed.
      setSelectedDetails((details) => {
        if (!details || details.invoice.id !== invoiceId) {
          return details;
        }

        return {
          ...details,
          invoice: {
            ...details.invoice,
            status: data.invoice.status
          }
        };
      });
      setMessage(`Invoice is now ${data.invoice.status}.`);
      setOpenMenuId(null);
      await loadInvoices();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setDecisionStatus(null);
      setActionInvoiceId(null);
    }
  }

  async function handleReviewDecision(status) {
    if (selectedDetails) {
      await updateInvoiceStatus(selectedDetails.invoice.id, status);
    }
  }

  async function handleReopen(invoiceId) {
    // Reopening a final decision is intentional, so ask before changing it back to pending review.
    if (!window.confirm('Move this invoice back to pending review?')) {
      return;
    }

    await updateInvoiceStatus(invoiceId, 'pending_review');
  }

  async function handleDelete(invoiceId) {
    // Deletion removes the database record and its stored PDF, so confirm the irreversible action.
    if (!window.confirm('Delete this pending invoice and its uploaded PDF? This cannot be undone.')) {
      return;
    }

    try {
      setActionInvoiceId(invoiceId);
      setMessage('');
      const response = await fetch(`/api/invoices/${invoiceId}`, { method: 'DELETE' });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'The invoice could not be deleted.');
      }

      if (selectedDetails?.invoice.id === invoiceId) {
        setSelectedDetails(null);
      }

      setMessage(data.message);
      setOpenMenuId(null);
      await loadInvoices();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setActionInvoiceId(null);
    }
  }

  const displayedInvoices = activeFilter === 'all'
    ? invoices
    : invoices.filter((invoice) => invoice.status === activeFilter);

  return (
    <section className="invoice-workspace" id="invoices" aria-labelledby="uploaded-invoices-title">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2 id="uploaded-invoices-title">Invoices</h2>
            <p>Select an invoice to inspect extracted details and review messages.</p>
          </div>
        </div>

        <div className="invoice-filters" aria-label="Invoice status filters">
          {invoiceFilters.map((filter) => (
            <button
              type="button"
              className={activeFilter === filter.value ? 'invoice-filter-active' : undefined}
              key={filter.value}
              onClick={() => setActiveFilter(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {message && <p className="workspace-message" role="status">{message}</p>}
        {loading ? <p className="empty-copy">Loading invoices...</p> : null}
        {!loading && invoices.length === 0 ? <p className="empty-copy">No invoices have been uploaded yet.</p> : null}
        {!loading && invoices.length > 0 && displayedInvoices.length === 0 ? (
          <p className="empty-copy">No invoices match this filter.</p>
        ) : null}

        {displayedInvoices.length > 0 ? (
          <div className="table-wrapper invoice-table-wrapper">
            <table className="invoice-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Invoice number</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th aria-label="Invoice actions" />
                </tr>
              </thead>
              <tbody>
                {displayedInvoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <button className="invoice-table-select" type="button" onClick={() => handleSelect(invoice.id)}>
                        {invoice.vendor_name || invoice.original_filename || `Invoice #${invoice.id}`}
                      </button>
                    </td>
                    <td>{invoice.invoice_number || 'Not extracted'}</td>
                    <td>{invoice.invoice_date || 'Not extracted'}</td>
                    <td>{displayAmount(invoice)}</td>
                    <td><span className={`status-badge status-${invoice.status === 'pending_review' ? 'pending' : invoice.status}`}>{invoice.status}</span></td>
                    <td>
                      <div className="invoice-row-actions">
                        {invoice.status === 'pending_review' ? (
                          <button type="button" className="extract-button" onClick={() => handleExtract(invoice.id)} disabled={processingId === invoice.id}>
                            {processingId === invoice.id ? 'Extracting...' : 'Extract Details'}
                          </button>
                        ) : null}
                        <div className="invoice-action-menu">
                          <button
                            type="button"
                            className="invoice-menu-toggle"
                            aria-label={`Actions for invoice ${invoice.id}`}
                            aria-expanded={openMenuId === invoice.id}
                            onClick={() => setOpenMenuId(openMenuId === invoice.id ? null : invoice.id)}
                          >
                            ⋮
                          </button>
                          {openMenuId === invoice.id ? (
                            <div className="invoice-menu" role="menu">
                              {invoice.status === 'pending_review' ? (
                                <>
                                  <button type="button" onClick={() => updateInvoiceStatus(invoice.id, 'approved')} disabled={actionInvoiceId === invoice.id}>Approve</button>
                                  <button type="button" onClick={() => updateInvoiceStatus(invoice.id, 'rejected')} disabled={actionInvoiceId === invoice.id}>Reject</button>
                                  <button type="button" className="invoice-menu-delete" onClick={() => handleDelete(invoice.id)} disabled={actionInvoiceId === invoice.id}>Delete</button>
                                </>
                              ) : (
                                <button type="button" onClick={() => handleReopen(invoice.id)} disabled={actionInvoiceId === invoice.id}>Move back to Pending Review</button>
                              )}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <InvoiceDetails
        details={selectedDetails}
        onReviewDecision={handleReviewDecision}
        decisionStatus={decisionStatus}
      />
    </section>
  );
}

export default InvoiceWorkspace;
