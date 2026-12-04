import { originalOf } from "./webp.js";

// A photo that uses the WebP copy when there is one, and quietly switches back
// to the original upload if the copy is missing or fails to load.
export default function Photo({ src, onError, ...props }) {
    return (
        <img
            src={src}
            {...props}
            onError={(e) => {
                const img = e.currentTarget;
                const original = originalOf(img.getAttribute("src"));
                if (original) {
                    img.src = original;
                    return;
                }
                onError?.(e);
            }}
        />
    );
}
