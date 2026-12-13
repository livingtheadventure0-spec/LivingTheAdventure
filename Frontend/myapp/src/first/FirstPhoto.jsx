import { firstPhoto } from "./firstPhoto.js";

/** Keeps the first photo on screen while the rest of the page gets ready (black when there is none). */
export default function FirstPhoto() {
    const first = firstPhoto();
    return (
        <div className="min-h-screen bg-black">
            {first && (
                <div className="relative overflow-hidden" style={{ height: first.height }}>
                    <img src={first.photo} alt="" className="absolute inset-0 h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/50 to-black" />
                </div>
            )}
        </div>
    );
}
