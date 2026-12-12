import API from "../api";

const MAX_MB = 20;

export const FILE_KINDS = [
  { field: "brochure_url", label: "PDF", ending: ".pdf", accept: ".pdf,application/pdf", type: "application/pdf" },
  { field: "presentation_url", label: "PPT", ending: ".pptx", accept: ".pptx", type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
];

/** Uploads a PDF or PowerPoint file to our file storage and returns its address. */
export async function uploadBrochure(file, kind) {
  // Checked by name: computers without PowerPoint don't report the file's type.
  if (!file.name.toLowerCase().endsWith(kind.ending)) throw new Error(`Please choose a ${kind.label} file that ends in ${kind.ending}.`);
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`Please choose a file smaller than ${MAX_MB} MB.`);
  const details = { folder: "document", name: file.name.slice(0, -kind.ending.length) || kind.label, content_type: kind.type, size_bytes: String(file.size), tags: "brochure" };
  const form = (extra) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ ...details, ...extra })) data.append(key, value);
    return data;
  };
  const { data: upload } = await API.post("/upload/presign", form());
  const response = await fetch(upload.upload_url, { method: "PUT", headers: { "Content-Type": kind.type }, body: file });
  if (!response.ok) throw new Error("The upload didn't finish. Please try again.");
  const { data: asset } = await API.post("/upload/register", form({ key: upload.key }));
  return asset.url;
}
