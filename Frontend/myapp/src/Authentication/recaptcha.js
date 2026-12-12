import { RecaptchaVerifier } from "firebase/auth";
import { auth } from "./firebase";

/**
 * A new invisible reCAPTCHA inside #recaptcha-container for each "send code".
 * Google allows one per element, for good, so every try gets its own element:
 * reusing it made the second try fail until the page was reloaded.
 */
export function freshRecaptcha() {
    try { window.recaptchaVerifier?.clear(); } catch { /* already cleared */ }
    window.recaptchaVerifier = null;

    const spot = document.createElement("div");
    document.getElementById("recaptcha-container").replaceChildren(spot);
    window.recaptchaVerifier = new RecaptchaVerifier(auth, spot, { size: "invisible" });
    return window.recaptchaVerifier;
}
