import { useEffect, useRef } from "react";

/** For the card a link points at: brings it into view. Put the returned ref on the card. */
export default function useOpened(opened) {
    const card = useRef(null);
    useEffect(() => {
        if (opened) card.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, [opened]);
    return card;
}
