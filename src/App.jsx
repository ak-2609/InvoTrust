import { useState } from 'react';
import InvoiceWorkspace from './components/InvoiceWorkspace';
import UploadInvoiceForm from './components/UploadInvoiceForm';
import './dashboard.css';

function App() {
  // A successful upload changes this value so the invoice list reloads without a page refresh.
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <main className="dashboard-main">
      <section className="dashboard-overview" id="dashboard" aria-labelledby="dashboard-title">
        <div>
          <h1 id="dashboard-title">InvoTrust</h1>
          <p className="header-description">Review invoices. Catch errors. Prevent duplicates.</p>
        </div>
      </section>

      <UploadInvoiceForm onUploadSuccess={() => setRefreshKey((value) => value + 1)} />
      <InvoiceWorkspace refreshKey={refreshKey} />
    </main>
  );
}

export default App;
