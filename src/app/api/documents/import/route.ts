import { createDocument } from "@/server/documents/service";
import { AppError } from "@/server/errors";
import { authed } from "@/server/http";
import { convertFile } from "@/server/import/convert";
import { IMPORT_MAX_BYTES } from "@/lib/import-rules";

/**
 * POST /api/documents/import (multipart/form-data, field "file").
 * Parses .txt/.md/.docx in memory (no file storage) and creates a new document.
 */
export const POST = authed(async (req, { actor, deps }) => {
  // Reject obviously oversized uploads before buffering the body.
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > IMPORT_MAX_BYTES + 64 * 1024) {
    throw new AppError("PAYLOAD_TOO_LARGE", "Files must be 1 MB or smaller.");
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new AppError("BAD_REQUEST", "Send the file as multipart/form-data in a field named \"file\".");
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    throw new AppError("BAD_REQUEST", "Choose a file to import.");
  }
  if (file.size > IMPORT_MAX_BYTES) {
    throw new AppError("PAYLOAD_TOO_LARGE", `"${file.name}" is larger than 1 MB.`);
  }

  const { title, content } = await convertFile(file.name, new Uint8Array(await file.arrayBuffer()));
  const doc = await createDocument(deps, actor, { title, content: content as { type: "doc" } });
  return Response.json(doc, { status: 201 });
});
