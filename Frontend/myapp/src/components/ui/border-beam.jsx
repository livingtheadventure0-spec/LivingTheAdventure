/*
 * A small glowing light that runs around the edge of its parent.
 * The parent needs `relative` and a border radius; the beam follows that radius.
 * Styles live in index.css (.border-beam). Stops moving for people who turn
 * off animations on their device.
 */
// variant "colorful": a rainbow line instead of a two-colour light.
export default function BorderBeam({ duration = 7, delay = 0, from = "#ffffff", to = "#5eead4", width = 1.5, variant }) {
    const extra = variant === "colorful" ? " border-beam--colorful" : "";
    const style = {
        "--beam-duration": `${duration}s`,
        "--beam-delay": `${-delay}s`,
        "--beam-from": from,
        "--beam-to": to,
        "--beam-width": `${width}px`,
    };
    return (
        <>
            <span aria-hidden="true" className={`border-beam border-beam--glow${extra}`} style={style} />
            <span aria-hidden="true" className={`border-beam${extra}`} style={style} />
        </>
    );
}
