import { useRef, useState } from "react";
import API from "../api";
import { photoToWebp, photoType, WEBP_FOLDERS } from "./photoToWebp";
import { videoFaststart } from "./videoFaststart";

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024;
// iPhone photos: turned into WebP (or JPG) in the browser before upload.
const HEIC_TYPES = ",image/heic,image/heif,.heic,.heif";

function formatFileSize(bytes) {
    if (bytes < 1024 * 1024) {
        return `${Math.round(bytes / 1024)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getErrorMessage(error) {
    if (error.response?.status === 404) {
        return "The deployed backend does not have the S3 upload routes yet. Deploy the backend branch and try again.";
    }

    return (
        error.response?.data?.detail ||
        error.response?.data?.message ||
        error.message ||
        "Upload failed. Please try again."
    );
}

async function uploadFileToS3({ file, folder, name, tags }) {
    const request = new FormData();
    request.append("folder", folder);
    request.append("name", name);
    request.append("content_type", file.type);
    request.append("size_bytes", String(file.size));
    request.append("tags", tags);

    const { data: upload } = await API.post("/upload/presign", request);

    let s3Response;

    try {
        s3Response = await fetch(upload.upload_url, {
            method: "PUT",
            headers: {
                "Content-Type": file.type,
            },
            body: file,
        });
    } catch {
        throw new Error(
            "The browser could not reach S3. Check the regional upload URL and bucket CORS configuration."
        );
    }

    if (!s3Response.ok) {
        throw new Error(
            `S3 upload failed with HTTP ${s3Response.status}. Check bucket CORS and AWS permissions.`
        );
    }

    const registration = new FormData();
    registration.append("key", upload.key);
    registration.append("name", name);
    registration.append("tags", tags);
    registration.append("folder", folder);
    registration.append("content_type", file.type);
    registration.append("size_bytes", String(file.size));

    const { data: savedAsset } = await API.post(
        "/upload/register",
        registration
    );

    return savedAsset;
}

// Videos keep their quality; the index is only moved to the front so they start sooner.
async function prepareVideo(file) {
    const { file: ready, changed } = await videoFaststart(file);
    return {
        file: ready,
        converted: false,
        note: changed ? "Arranged to start playing sooner on the website (same quality)." : "",
    };
}

export default function ImageUploadField({
    label,
    folder,
    value,
    onChange,
    accept,
    kind = "image",
    helperText,
    prepare = photoToWebp, // gets a picked photo ready: (file, folder) => { file, converted, note }
    dark = false, // for white pictures with a see-through background
}) {
    const fileInputRef = useRef(null);
    const isPhotoFolder = WEBP_FOLDERS.has(folder);
    const acceptTypes =
        accept ?? `image/jpeg,image/png,image/webp,image/gif${isPhotoFolder ? HEIC_TYPES : ""}`;

    const [name, setName] = useState("");
    const [tags, setTags] = useState("");
    const [isUploading, setIsUploading] = useState(false);
    const [stage, setStage] = useState("");
    const [errorMessage, setErrorMessage] = useState("");
    const [successMessage, setSuccessMessage] = useState("");

    async function handleFileChange(event) {
        const file = event.target.files?.[0];

        if (!file) {
            return;
        }

        setErrorMessage("");
        setSuccessMessage("");

        if (file.size === 0 || file.size > MAX_FILE_SIZE_BYTES) {
            setErrorMessage("Choose a non-empty file smaller than 100 MB.");
            event.target.value = "";
            return;
        }

        if (!photoType(file) || photoType(file) === "application/octet-stream") {
            setErrorMessage("The selected file type is not supported.");
            event.target.value = "";
            return;
        }

        const mediaName = (
            name.trim() || file.name.replace(/\.[^.]+$/, "")
        ).trim();

        setIsUploading(true);

        try {
            setStage(kind === "video" ? "Preparing…" : "Optimizing…");
            const prepared =
                kind === "video"
                    ? await prepareVideo(file)
                    : await prepare(file, folder);
            setStage("Uploading…");

            const asset = await uploadFileToS3({
                file: prepared.file,
                folder,
                name: mediaName,
                tags,
            });

            onChange(asset.url);

            const sizes = prepared.converted
                ? `Saved as ${prepared.file.type === "image/webp" ? "WebP" : "JPG"}: ${formatFileSize(file.size)} → ${formatFileSize(prepared.file.size)}, same picture size.`
                : `Uploaded ${formatFileSize(prepared.file.size)}.`;
            setSuccessMessage(
                asset.reused
                    ? "This file already exists. The existing asset was reused."
                    : [sizes, prepared.note].filter(Boolean).join(" ")
            );
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsUploading(false);
            setStage("");
            event.target.value = "";
        }
    }

    function handleRemove() {
        onChange("");
        setSuccessMessage("");
        setErrorMessage("");
    }

    return (
        <div className="min-w-0">
            <label className="mb-2 block text-sm font-medium text-[#0F172A]">
                {label}
            </label>

            <div className="rounded-lg border border-[#E3E8F0] bg-white p-3 sm:p-4">
                {value ? (
                    <div className={`mb-3 overflow-hidden rounded-lg ${dark ? "bg-[#334155] p-4" : "bg-[#0F3D91]/5"}`}>
                        {kind === "video" ? (
                            <video
                                src={value}
                                controls
                                className="max-h-56 w-full object-contain"
                            />
                        ) : (
                            <img
                                src={value}
                                alt={label}
                                className="max-h-56 w-full object-contain"
                            />
                        )}
                    </div>
                ) : (
                    <div className="mb-3 flex min-h-24 flex-col items-center justify-center rounded-lg border border-dashed border-[#E3E8F0] bg-[#F3F6FB]/50 px-3 py-5 text-center">
                        <span className="text-sm font-medium text-[#0F172A]">
                            No {kind === "video" ? "video" : "photo"} yet
                        </span>
                        <span className="mt-1 text-xs text-[#5B6475]">
                            It uploads as soon as you choose it
                        </span>
                    </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                    <label
                        className={`inline-flex cursor-pointer items-center rounded-lg bg-[#0F3D91] px-3 py-2 text-sm font-medium text-white transition hover:bg-[#1E4FB4] ${isUploading ? "pointer-events-none opacity-50" : ""}`}
                    >
                        {isUploading
                            ? stage || "Uploading…"
                            : value
                              ? "Replace file"
                              : `Upload ${kind === "video" ? "video" : "photo"}`}

                        <input
                            ref={fileInputRef}
                            type="file"
                            accept={acceptTypes}
                            disabled={isUploading}
                            onChange={handleFileChange}
                            className="hidden"
                        />
                    </label>

                    {value && (
                        <button
                            type="button"
                            disabled={isUploading}
                            onClick={handleRemove}
                            className="rounded-lg border border-[#E3E8F0] px-3 py-2 text-sm text-[#0F172A] transition hover:border-[#B42318] hover:text-[#B42318] disabled:opacity-50"
                        >
                            Remove
                        </button>
                    )}

                    <span className="text-xs text-[#5B6475]">
                        Maximum 100 MB
                    </span>
                </div>

                <details className="mt-3">
                    <summary className="cursor-pointer text-sm text-[#5B6475]">Name and tags (optional)</summary>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <input
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            className="min-w-0 rounded-lg border border-[#E3E8F0] px-3 py-2 text-sm outline-none focus:border-[#1E4FB4]"
                            placeholder="Media name (optional)"
                            aria-label="Media name"
                        />
                        <input
                            value={tags}
                            onChange={(event) => setTags(event.target.value)}
                            className="min-w-0 rounded-lg border border-[#E3E8F0] px-3 py-2 text-sm outline-none focus:border-[#1E4FB4]"
                            placeholder="Tags, comma-separated"
                            aria-label="Media tags"
                        />
                    </div>
                </details>

                {helperText && (
                    <p className="mt-2 text-xs text-[#5B6475]">
                        {helperText}
                    </p>
                )}

                {errorMessage && (
                    <p
                        role="alert"
                        className="mt-2 rounded-lg bg-[#FDECEA] p-2 text-sm text-[#B42318]"
                    >
                        {errorMessage}
                    </p>
                )}

                {successMessage && (
                    <p
                        role="status"
                        className="mt-2 rounded-lg bg-[#E9F6EF] p-2 text-sm text-[#15803D]"
                    >
                        {successMessage}
                    </p>
                )}
            </div>
        </div>
    );
}
