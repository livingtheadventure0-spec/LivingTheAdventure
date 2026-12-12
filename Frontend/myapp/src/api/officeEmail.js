// Emails a website form to the office inbox (Web3Forms: this key can only send to us).
const ACCESS_KEY = "9eba54f3-c273-4d08-939b-0fedcc697d8d";

export async function emailOffice(fields) {
    const form = new FormData();
    form.append("access_key", ACCESS_KEY);
    for (const [name, value] of Object.entries(fields)) form.append(name, value ?? "");
    const response = await fetch("https://api.web3forms.com/submit", { method: "POST", body: form });
    const data = await response.json();
    if (!data.success) throw new Error(data.message || "Something went wrong.");
}

// Saves a form in the admin's Enquiries inbox and emails it too. Either one working is enough.
// `spam` = the hidden field was filled in, so no email is sent.
export async function saveAndEmail({ save, email, spam }) {
    const [saved, emailed] = await Promise.allSettled([
        save(),
        spam ? Promise.reject(new Error("skipped")) : emailOffice(email),
    ]);
    if (saved.status === "rejected" && emailed.status === "rejected") {
        throw new Error(saved.reason?.fromServer ? saved.reason.message : "Network error. Please try again.");
    }
}

/** POST JSON to our server; its own message is kept when it refuses. */
export async function postForm(url, body) {
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (response.ok) return;
    const answer = await response.json().catch(() => ({}));
    const error = new Error(typeof answer.detail === "string" ? answer.detail : "Please check the form and try again.");
    error.fromServer = typeof answer.detail === "string";
    throw error;
}
