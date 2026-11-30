const Groq = require('groq-sdk');

class GroqExtractionError extends Error {}

// Groq allows a 20 MB request. Keep 2 MB for HTTP and provider overhead.
const maximumRequestPayloadBytes = 18 * 1000 * 1000;

const extractionInstructions = `You extract information from supplier invoices. Review every provided page together.
Return JSON only, following this exact shape:
{
  "documentType": "invoice" or "not_invoice",
  "vendorName": string or null,
  "invoiceNumber": string or null,
  "invoiceDate": "YYYY-MM-DD" or null,
  "dueDate": "YYYY-MM-DD" or null,
  "currency": three-letter currency code or null,
  "subtotal": decimal string or null,
  "tax": decimal string or null,
  "grandTotal": decimal string or null,
  "lineItems": [{"description": string or null, "quantity": decimal string or null, "unitPrice": decimal string or null, "lineTotal": decimal string or null}]
}
If the document is not an invoice, set documentType to "not_invoice" and every other field to null or an empty array.
Never invent, infer, or calculate missing or unreadable values. Use null instead.
Keep values as shown where practical. Do not confuse invoice date with due date.`;

async function extractInvoiceFromImages(images) {
  // The key is read only by the backend. React never receives it.
  if (!process.env.GROQ_API_KEY) {
    throw new GroqExtractionError('Groq is not configured on the server.');
  }

  const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
    timeout: 60000,
    logLevel: 'off',
  });
  // All pages are sent in one request so the model can use information across the invoice.
  const imageMessages = images.map((image) => ({
    type: 'image_url',
    image_url: {
      url: `data:image/png;base64,${image.toString('base64')}`,
    },
  }));

  // JSON mode makes the next normalization step predictable, but the response is still validated.
  const requestOptions = {
    model: process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b',
    response_format: { type: 'json_object' },
    temperature: 0.1,
    max_completion_tokens: 2048,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: extractionInstructions },
        ...imageMessages,
      ],
    }],
  };

  // This serialized object contains the Base64 image text, data-URI prefixes,
  // prompt, and Groq request options that are sent to the API.
  const requestPayloadBytes = Buffer.byteLength(JSON.stringify(requestOptions), 'utf8');

  if (requestPayloadBytes > maximumRequestPayloadBytes) {
    throw new GroqExtractionError('The rendered invoice pages are too large to send for AI extraction.');
  }

  let completion;
  try {
    completion = await groq.chat.completions.create(requestOptions);
  } catch (error) {
    const sdkError = error && typeof error === 'object' ? error : {};
    const providerError = sdkError.error && typeof sdkError.error === 'object' ? sdkError.error : {};
    const headers = sdkError.headers;
    const requestId = headers && typeof headers.get === 'function'
      ? headers.get('x-request-id') || headers.get('request-id')
      : null;
    // Log only safe provider diagnostics. The request contains invoice images and must not be logged.
    const diagnostic = {
      name: typeof sdkError.name === 'string' ? sdkError.name : 'UnknownError',
      providerMessage: typeof providerError.message === 'string'
        ? providerError.message
        : (typeof sdkError.message === 'string' ? sdkError.message : undefined),
    };

    if (typeof sdkError.status === 'number') {
      diagnostic.status = sdkError.status;
    }

    if (typeof providerError.code === 'string') {
      diagnostic.code = providerError.code;
    }

    if (typeof requestId === 'string') {
      diagnostic.requestId = requestId;
    }

    console.error('Groq API request failed:', diagnostic);
    throw new GroqExtractionError('Groq could not extract invoice information.');
  }

  const content = completion.choices[0]?.message?.content;

  try {
    // A successful HTTP request can still contain invalid JSON, so parse it separately.
    return JSON.parse(content);
  } catch (error) {
    throw new GroqExtractionError('Groq returned an invalid extraction response.');
  }
}

module.exports = {
  GroqExtractionError,
  extractInvoiceFromImages,
};
