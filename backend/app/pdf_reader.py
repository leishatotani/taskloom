"""Read PRD text from an uploaded PDF, text or markdown file."""
from __future__ import annotations

MAX_CHARS = 200_000


def extract_text(data: bytes, filename: str) -> str:
    name = filename.lower()
    if name.endswith(".pdf") or data[:5] == b"%PDF-":
        import pymupdf as fitz  # PyMuPDF, imported lazily

        try:
            with fitz.open(stream=data, filetype="pdf") as doc:
                text = "\n".join(page.get_text() for page in doc)
        except Exception as e:
            raise ValueError(f"Could not read PDF: {e}")
    elif name.endswith((".txt", ".md", ".markdown")) or not name:
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            raise ValueError("File is not valid UTF-8 text")
    else:
        raise ValueError("Unsupported file type; upload a .pdf, .txt or .md file")
    text = text.strip()
    if not text:
        raise ValueError("No text found in the file (scanned PDFs need OCR)")
    return text[:MAX_CHARS]
