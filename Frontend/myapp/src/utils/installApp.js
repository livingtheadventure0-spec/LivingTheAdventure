// Android browsers fire this once, early, so capture it when the app loads.
let installPrompt = null;

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
});

window.addEventListener('appinstalled', () => {
    installPrompt = null;
});

export const isInstalled = () =>
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

export const isIos = () =>
    /iphone|ipad|ipod/i.test(window.navigator.userAgent);

// Opens the browser's own install dialog. Returns false if it has none.
export async function promptInstall() {
    if (!installPrompt) return false;
    const event = installPrompt;
    installPrompt = null;
    await event.prompt();
    return true;
}
