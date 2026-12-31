import zlib from "node:zlib";
import { extractText, getDocumentProxy } from "unpdf";

export const MAX_RESUME_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_PDF_PAGES = 15;
export const MAX_DOCX_UNZIPPED_BYTES = 16 * 1024 * 1024; // 16 MB
export const MAX_DOCX_XML_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_ZIP_ENTRIES = 500;

export class ResumeParseError extends Error {
  readonly code:
    | "EMPTY_FILE"
    | "FILE_TOO_LARGE"
    | "UNSUPPORTED_TYPE"
    | "PAGE_LIMIT_EXCEEDED"
    | "ZIP_BOMB_DETECTED"
    | "CORRUPT_FILE"
    | "NO_TEXT_EXTRACTED";

  constructor(
    code: ResumeParseError["code"],
    message: string,
  ) {
    super(message);
    this.name = "ResumeParseError";
    this.code = code;
  }
}

export type DetectedResumeFormat = "pdf" | "docx";

export interface ParsedResumeResult {
  format: DetectedResumeFormat;
  text: string;
  pageCount?: number;
  byteSize: number;
}

export function detectFileFormatByMagicBytes(
  buffer: Uint8Array,
): DetectedResumeFormat | null {
  if (buffer.length < 5) return null;

  // PDF starts with "%PDF-" (0x25 0x50 0x44 0x46 0x2D)
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return "pdf";
  }

  // DOCX (ZIP) starts with "PK\x03\x04"
  if (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    return "docx";
  }

  return null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    );
}

function extractTextFromWordXml(xml: string): string {
  const withBreaks = xml
    .replace(/<w:tab[^>]*\/>/g, "\t")
    .replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:tc>/g, "  ");
  const stripped = withBreaks.replace(/<[^>]+>/g, "");
  return decodeXmlEntities(stripped)
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

function inflateLimitedRaw(compressed: Buffer, maxBytes: number): Buffer {
  try {
    return zlib.inflateRawSync(compressed, { maxOutputLength: maxBytes });
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: unknown }).code)
        : "";
    if (code === "ERR_BUFFER_TOO_LARGE" || err instanceof RangeError) {
      throw new ResumeParseError(
        "ZIP_BOMB_DETECTED",
        "DOCX uncompressed content exceeds safety limit.",
      );
    }
    throw new ResumeParseError(
      "CORRUPT_FILE",
      "Could not decompress DOCX archive; the file may be corrupt.",
    );
  }
}

/**
 * Pure Node.js ZIP Central Directory reader for DOCX with strict unzipped-size and entry-count limits.
 * Parses strictly in memory without writing temporary files.
 */
export function extractDocxTextInMemory(buffer: Buffer): string {
  // Locate End of Central Directory (EOCD: 0x06054b50)
  const minOffset = Math.max(0, buffer.length - 65_557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new ResumeParseError(
      "CORRUPT_FILE",
      "Invalid DOCX archive (missing ZIP central directory).",
    );
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new ResumeParseError(
      "ZIP_BOMB_DETECTED",
      `DOCX contains too many archive entries (${totalEntries}).`,
    );
  }
  if (
    centralDirOffset + centralDirSize > buffer.length ||
    centralDirOffset < 0
  ) {
    throw new ResumeParseError("CORRUPT_FILE", "Corrupt DOCX central directory.");
  }

  let cursor = centralDirOffset;
  let totalUncompressedDeclared = 0;
  let totalActualUncompressed = 0;
  const xmlParts: string[] = [];
  let sawWordDocument = false;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new ResumeParseError("CORRUPT_FILE", "Corrupt DOCX entry header.");
    }

    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    totalUncompressedDeclared += uncompressedSize;
    if (totalUncompressedDeclared > MAX_DOCX_UNZIPPED_BYTES) {
      throw new ResumeParseError(
        "ZIP_BOMB_DETECTED",
        "DOCX uncompressed size exceeds 16 MB safety limit.",
      );
    }

    const nameEnd = cursor + 46 + nameLen;
    if (nameEnd > buffer.length) {
      throw new ResumeParseError("CORRUPT_FILE", "Corrupt DOCX filename entry.");
    }
    const entryName = buffer.subarray(cursor + 46, nameEnd).toString("utf8");
    cursor = nameEnd + extraLen + commentLen;

    const isRelevantXml =
      entryName === "word/document.xml" ||
      /^word\/(?:header|footer)\d*\.xml$/.test(entryName);
    if (!isRelevantXml) continue;

    if (entryName === "word/document.xml") {
      sawWordDocument = true;
    }

    if (
      localHeaderOffset + 30 > buffer.length ||
      buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50
    ) {
      throw new ResumeParseError("CORRUPT_FILE", "Corrupt DOCX local file header.");
    }

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      throw new ResumeParseError("CORRUPT_FILE", "Truncated DOCX data stream.");
    }

    const compressedSlice = buffer.subarray(dataStart, dataEnd);
    let xmlBuffer: Buffer;

    if (compressionMethod === 0) {
      if (compressedSlice.length > MAX_DOCX_XML_BYTES) {
        throw new ResumeParseError(
          "ZIP_BOMB_DETECTED",
          "DOCX XML entry exceeds 4 MB limit.",
        );
      }
      xmlBuffer = compressedSlice;
    } else if (compressionMethod === 8) {
      xmlBuffer = inflateLimitedRaw(compressedSlice, MAX_DOCX_XML_BYTES);
    } else {
      throw new ResumeParseError(
        "CORRUPT_FILE",
        `Unsupported DOCX compression method (${compressionMethod}).`,
      );
    }

    totalActualUncompressed += xmlBuffer.length;
    if (totalActualUncompressed > MAX_DOCX_UNZIPPED_BYTES) {
      throw new ResumeParseError(
        "ZIP_BOMB_DETECTED",
        "DOCX uncompressed XML exceeds safety limit.",
      );
    }

    const extracted = extractTextFromWordXml(xmlBuffer.toString("utf8"));
    if (extracted) {
      xmlParts.push(extracted);
    }
  }

  if (!sawWordDocument) {
    throw new ResumeParseError(
      "UNSUPPORTED_TYPE",
      "ZIP archive is not a valid Word (.docx) document (missing word/document.xml).",
    );
  }

  const combined = xmlParts.join("\n").trim();
  if (!combined) {
    throw new ResumeParseError(
      "NO_TEXT_EXTRACTED",
      "No readable text was found inside this DOCX file.",
    );
  }
  return combined;
}

export async function parsePdfInMemory(
  buffer: Buffer,
): Promise<{ text: string; pageCount: number }> {
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
  } catch {
    throw new ResumeParseError(
      "CORRUPT_FILE",
      "Could not open PDF file. It may be corrupted or password-protected.",
    );
  }

  try {
    const totalPages = pdf.numPages ?? 0;
    if (totalPages > MAX_PDF_PAGES) {
      throw new ResumeParseError(
        "PAGE_LIMIT_EXCEEDED",
        `PDF has ${totalPages} pages, which exceeds the ${MAX_PDF_PAGES}-page resume limit.`,
      );
    }
    const result = await extractText(pdf, { mergePages: true });
    const rawText = Array.isArray(result.text)
      ? result.text.join("\n")
      : String(result.text ?? "");
    const text = rawText.replace(/\u0000/g, "").trim();
    if (text.length < 20) {
      throw new ResumeParseError(
        "NO_TEXT_EXTRACTED",
        "Could not extract selectable text from this PDF (it may be a scanned image). Please upload a text-based PDF or DOCX.",
      );
    }
    return {
      text,
      pageCount: result.totalPages ?? totalPages,
    };
  } catch (err) {
    if (err instanceof ResumeParseError) throw err;
    throw new ResumeParseError(
      "CORRUPT_FILE",
      "Failed to extract text from PDF; the file may be malformed.",
    );
  } finally {
    await pdf.loadingTask?.destroy().catch(() => {});
  }
}

export async function parseResumeBuffer(
  buffer: Buffer,
): Promise<ParsedResumeResult> {
  if (!buffer || buffer.length === 0) {
    throw new ResumeParseError("EMPTY_FILE", "Uploaded file is empty.");
  }
  if (buffer.length > MAX_RESUME_BYTES) {
    throw new ResumeParseError(
      "FILE_TOO_LARGE",
      "Resume exceeds the 4 MB maximum upload size.",
    );
  }

  const format = detectFileFormatByMagicBytes(buffer);
  if (!format) {
    throw new ResumeParseError(
      "UNSUPPORTED_TYPE",
      "Only PDF and Word (.docx) resumes are supported (checked by file signature).",
    );
  }

  if (format === "pdf") {
    const { text, pageCount } = await parsePdfInMemory(buffer);
    return { format, text, pageCount, byteSize: buffer.length };
  }

  const text = extractDocxTextInMemory(buffer);
  return { format, text, byteSize: buffer.length };
}
