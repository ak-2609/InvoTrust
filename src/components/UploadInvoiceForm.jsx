import { useState } from 'react';

function UploadInvoiceForm({ onUploadSuccess }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  function handleFileChange(event) {
    const file = event.target.files[0];

    setMessage('');
    setMessageType('');
    setSelectedFile(file || null);
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!selectedFile) {
      setMessage('Choose a PDF invoice before uploading.');
      setMessageType('error');
      return;
    }

    // This gives an immediate browser message; the server repeats the validation for safety.
    if (!selectedFile.name.toLowerCase().endsWith('.pdf')) {
      setMessage('Only PDF files can be uploaded.');
      setMessageType('error');
      return;
    }

    // FormData sends the file as multipart data, which Multer reads on the Express server.
    const formData = new FormData();
    formData.append('invoice', selectedFile);

    setIsUploading(true);
    setMessage('');

    try {
      const response = await fetch('/api/invoices/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'The invoice could not be uploaded.');
      }

      setMessage(`${data.invoice.originalFilename} was uploaded and is pending review.`);
      setMessageType('success');
      setSelectedFile(null);
      event.target.reset();
      onUploadSuccess();
    } catch (error) {
      setMessage(error.message || 'The invoice could not be uploaded.');
      setMessageType('error');
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <section className="upload-panel" id="upload-invoice" aria-labelledby="upload-invoice-title">
      <div>
        <p className="section-label">New invoice</p>
        <h2 id="upload-invoice-title">Upload a supplier invoice</h2>
        <p>Upload one PDF up to 10 MB. It will be added to the review queue.</p>
      </div>

      <form className="upload-form" onSubmit={handleSubmit}>
        <label htmlFor="invoice-file">Invoice PDF</label>
        <div className="upload-controls">
          <input
            id="invoice-file"
            name="invoice"
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleFileChange}
          />
          <button type="submit" disabled={isUploading}>
            {isUploading ? 'Uploading...' : 'Upload PDF'}
          </button>
        </div>
        {message && (
          <p className={`upload-message upload-message-${messageType}`} role="status">
            {message}
          </p>
        )}
      </form>
    </section>
  );
}

export default UploadInvoiceForm;
