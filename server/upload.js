const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

// Uploaded PDFs stay on the server; only their metadata is stored in PostgreSQL.
const uploadsDirectory = path.join(__dirname, '..', 'uploads');

fs.mkdirSync(uploadsDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadsDirectory,
  filename: (request, file, callback) => {
    // A generated name prevents two suppliers' files from overwriting each other.
    callback(null, `${crypto.randomUUID()}.pdf`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: (request, file, callback) => {
    // Check both values because either one alone is easy for a browser to misreport.
    const hasPdfMimeType = file.mimetype === 'application/pdf';
    const hasPdfExtension = path.extname(file.originalname).toLowerCase() === '.pdf';

    if (hasPdfMimeType && hasPdfExtension) {
      callback(null, true);
      return;
    }

    callback(new Error('Only PDF files are allowed.'));
  },
});

module.exports = upload;
