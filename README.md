# Challenge for Associate Developer
# The Invoice That Almost Got Paid: InvoTrust

## The problem, in my words

The city council receives many supplier invoices every week. Manually entering invoice details takes time and can lead to mistakes, including duplicate payments.

InvoTrust helps clerks upload invoices, extract important details using AI, and identify invoices that need further checking before approval.

AI does not approve invoices. The clerk makes the final decision.

## Questions I asked (and the answers), and questions I'd still ask

- **What invoice formats do suppliers use?** I assumed invoices are uploaded as PDFs.
- **How should duplicate invoices be handled?** They should be flagged for human review, not automatically rejected.
- **What happens when invoice details are missing?** The invoice should be flagged for human review.
- **Who makes the final approval decision?** The clerk, not the AI.

Questions I'd still ask:

- Are there any data security or file storage rules?
- Should the tool connect to the council's existing payment system?
- How long should uploaded invoices be stored?

## Assumptions I made

- Only PDF invoices are supported.
- Each PDF can have a maximum of 3 pages and 10 MB.
- Scanned invoices are supported when provided as PDFs.
- Missing or incorrect details should be flagged for human review.
- Vendor name and invoice number are used to check possible duplicates.
- AI extraction does not automatically approve invoices.
- A clerk makes the final approval or rejection decision.

## What I built and how to run it

**Features:**

- Upload supplier invoice PDFs.
- Extract vendor name, invoice number, dates, line items, and totals using Groq Vision.
- Display extracted invoice details.
- Flag missing information, possible duplicates, and mathematical errors.
- Allow clerks to approve, reject, reopen, and delete pending invoices.
- Store invoice details in PostgreSQL.

**Technologies used:**

- React and Vite
- Node.js and Express
- PostgreSQL
- Groq Vision
- JavaScript and CSS

**Run locally:**

1. Install Node.js and PostgreSQL.

2. Clone the repository:

```bash
git clone https://github.com/ak-2609/InvoTrust.git
```

3. Open the project folder:

```bash
cd InvoTrust
```

4. Install the required packages:

```bash
npm install
```

5. Create a PostgreSQL database named `invotrust`.

6. Open pgAdmin and run these SQL files in order:

- `database/schema.sql`
- `database/migrations/001_add_invoice_file_fields.sql`

7. Create a `.env` file in the project root and add your database details and Groq API key:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=invotrust
DB_USER=your_postgres_user
DB_PASSWORD=your_postgres_password
GROQ_API_KEY=your_groq_api_key
GROQ_VISION_MODEL=qwen/qwen3.8-27b
```

8. Start the application:

```bash
npm run dev
```

9. Open the application in your browser:

```text
http://localhost:5173
```

## How I checked it works

I tested InvoTrust using different PDF documents:

- Clean invoice.
- Invoice with USD Currency
- Scanned invoice that was also a duplicate.
- Invoice with an incorrect total.
- Invoice with missing details.
- Non-invoice document.

I manually compared the extracted values with the original PDF documents and checked the warnings displayed by the application.

The scanned invoice had five line items with missing or unreadable values, showing that poor-quality documents may need extra human review.

For detailed test cases and results, see [VERIFICATION_LOG.md](VERIFICATION_LOG.md).

## How I used AI tools

I used AI tools as a learning and development aid throughout this project. They helped me understand the requirements, plan the implementation, write and improve code, and troubleshoot errors.

I reviewed the code, made the necessary changes, and tested the application myself to check that it worked as expected.

Groq Vision is used in the application to extract information from invoice PDFs. The extracted information is checked by the backend, and the clerk makes the final decision.

## What I'd do next with more time

- Support direct JPG and PNG uploads.
- Improve extraction accuracy for poor-quality scans.
- Improve duplicate detection.
- Allow clerks to open the matching invoice from a duplicate warning.
- Test with more invoice formats.

## Demo: https://drive.google.com/file/d/1lK4phDxPZXzZkIChYxtqsyrhy-gmrhbB/view?usp=sharing
