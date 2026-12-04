import { useState } from "react";
import API from "../api";
import { photoToWebp, photoType } from "./photoToWebp";

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024;
const SUPPORTED_IMAGE_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    // iPhone photos: turned into WebP (or JPG) in the browser before upload.
    "image/heic",
    "image/heif",
]);

async function uploadGalleryImage(file, folder, originalName = file.name) {
    const name = originalName.replace(/\.[^.]+$/, "");
    const request = new FormData();

    request.append("folder", folder);
    request.append("name", name);
    request.append("content_type", file.type);
    request.append("size_bytes", String(file.size));
    request.append("tags", "gallery");

    const { data: upload } = await API.post("/upload/presign", request);

    let response;
    try {
        response = await fetch(upload.upload_url, {
            method: "PUT",
            headers: { "Content-Type": file.type },
            body: file,
        });
    } catch {
        throw new Error(
            "The browser could not reach S3. Check the regional URL and bucket CORS."
        );
    }

    if (!response.ok) {
        throw new Error(`S3 upload failed with HTTP ${response.status}.`);
    }

    const registration = new FormData();
    registration.append("key", upload.key);
    registration.append("name", name);
    registration.append("tags", "gallery");
    registration.append("folder", folder);
    registration.append("content_type", file.type);
    registration.append("size_bytes", String(file.size));

    const { data: asset } = await API.post(
        "/upload/register",
        registration
    );

    return asset;
}

function formatSize(bytes) {
    return bytes < 1024 * 1024
        ? `${Math.round(bytes / 1024)} KB`
        : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getUploadError(error) {
    if (error.response?.status === 404) {
        return "The deployed backend does not have the new upload routes yet.";
    }

    return (
        error.response?.data?.detail ||
        error.message ||
        "Upload failed. Please try again."
    );
}

export default function GalleryUploadField({
    label,
    folder,
    values = [],
    onChange,
    helperText,
}) {
    const [isUploading, setIsUploading] = useState(false);
    const [progress, setProgress] = useState("");
    const [errorMessage, setErrorMessage] = useState("");
    const [successMessage, setSuccessMessage] = useState("");

    async function handleFilesChange(event) {
        const files = Array.from(event.target.files || []);

        if (files.length === 0) {
            return;
        }

        setIsUploading(true);
        setErrorMessage("");
        setSuccessMessage("");

        const uploadedUrls = [];
        const failures = [];
        let bytesBefore = 0;
        let bytesAfter = 0;

        for (const [position, file] of files.entries()) {
            setProgress(`${position + 1} of ${files.length}…`);
            try {
                if (
                    file.size === 0 ||
                    file.size > MAX_FILE_SIZE_BYTES
                ) {
                    throw new Error(
                        "Choose a non-empty image smaller than 100 MB."
                    );
                }

                if (!SUPPORTED_IMAGE_TYPES.has(photoType(file))) {
                    throw new Error(
                        "Supported formats are JPG, PNG, WebP, GIF and HEIC."
                    );
                }

                const prepared = await photoToWebp(file, folder);
                const asset = await uploadGalleryImage(prepared.file, folder, file.name);
                uploadedUrls.push(asset.url);
                bytesBefore += file.size;
                bytesAfter += prepared.file.size;
            } catch (error) {
                failures.push(`${file.name}: ${getUploadError(error)}`);
            }
        }

        if (uploadedUrls.length > 0) {
            onChange([...new Set([...values, ...uploadedUrls])]);
            const saved =
                bytesAfter < bytesBefore
                    ? ` ${formatSize(bytesBefore)} → ${formatSize(bytesAfter)} (same picture size).`
                    : "";
            setSuccessMessage(
                `${uploadedUrls.length} image(s) uploaded successfully.${saved}`
            );
        }

        if (failures.length > 0) {
            setErrorMessage(failures.join(" "));
        }

        setIsUploading(false);
        setProgress("");
        event.target.value = "";
    }

    function removeImage(indexToRemove) {
        onChange(values.filter((_, index) => index !== indexToRemove));
    }

    return (
        <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-[.12em] text-[#5B6475]">
                {label}
            </label>

            <div className="rounded-lg border border-[#0F172A]/15 bg-white p-3 sm:p-4">
                <div className="flex flex-wrap gap-3">
                    {values.map((url, index) => (
                        <div
                            key={`${url}-${index}`}
                            className="group relative h-24 w-24 overflow-hidden rounded-lg border border-[#0F172A]/10"
                        >
                            <img
                                src={url}
                                alt={`Gallery image ${index + 1}`}
                                className="h-full w-full object-cover"
                            />
                            <button
                                type="button"
                                onClick={() => removeImage(index)}
                                aria-label={`Remove gallery image ${index + 1}`}
                                className="absolute right-1 top-1 rounded-lg bg-[#0F3D91]/85 px-2 py-1 text-xs text-white transition hover:bg-[#C2362F]"
                            >
                                Remove
                            </button>
                        </div>
                    ))}

                    <label
                        className={`flex h-24 w-32 flex-col items-center justify-center rounded-lg border border-dashed border-[#0F172A]/25 bg-[#F3F6FB]/50 text-center transition hover:border-[#1E4FB4] ${isUploading ? "pointer-events-none opacity-60" : "cursor-pointer"}`}
                    >
                        <span className="text-sm font-semibold text-[#0F172A]">
                            {isUploading ? `Uploading ${progress}` : "+ Add images"}
                        </span>
                        <span className="mt-1 text-[11px] text-[#5B6475]">
                            Select multiple files
                        </span>
                        <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif"
                            multiple
                            disabled={isUploading}
                            onChange={handleFilesChange}
                            className="hidden"
                        />
                    </label>
                </div>

                {helperText && (
                    <p className="mt-3 text-xs text-[#5B6475]">
                        {helperText}
                    </p>
                )}

                {errorMessage && (
                    <p
                        role="alert"
                        className="mt-2 rounded-lg bg-[#C2362F]/10 p-2 text-sm text-[#C2362F]"
                    >
                        {errorMessage}
                    </p>
                )}

                {successMessage && (
                    <p
                        role="status"
                        className="mt-2 rounded-lg bg-[#15803D]/10 p-2 text-sm text-[#15803D]"
                    >
                        {successMessage}
                    </p>
                )}

                <p className="mt-2 text-xs text-[#5B6475]">
                    Images upload directly to S3 · Maximum 100 MB per file
                </p>
            </div>
        </div>
    );
}
