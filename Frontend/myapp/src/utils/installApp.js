// Android/desktop Chrome and Edge fire this once, early, so capture it when the app loads.
let installPrompt = null;
let dialog = null;

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    if (dialog) dialog.externalPromptEvent = event;
});

window.addEventListener('appinstalled', () => {
    installPrompt = null;
    dialog?.hideDialog();
});

export const isInstalled = () =>
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

/**
 * Opens the "Install Living" window (pwa-install library): app-store style with
 * icon, description and screenshots, and step-by-step help on iPhone/Safari.
 * The library is only downloaded the first time someone asks for it.
 */
export async function openInstallDialog() {
    if (!dialog) {
        await import('@khmyznikov/pwa-install');
        dialog = document.createElement('pwa-install');
        dialog.setAttribute('manifest-url', '/manifest.webmanifest');
        dialog.setAttribute('manual-apple', '');
        dialog.setAttribute('manual-chrome', '');
        // The description already comes from the app settings (manifest).
        dialog.setAttribute('disable-install-description', '');
        document.body.appendChild(dialog);
        await customElements.whenDefined('pwa-install');
        if (installPrompt) dialog.externalPromptEvent = installPrompt;
        // Let it finish its first render, otherwise the first showDialog() is lost.
        await dialog.updateComplete;
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    dialog.showDialog(true);
    await dialog.updateComplete;
    applySiteTheme(dialog.shadowRoot);

    // Phones: the library opens a small bar at the bottom. Someone who tapped
    // "Get the app" wants to see it, so slide the whole sheet up straight away.
    const sheet = dialog.shadowRoot?.querySelector('.install-dialog.mobile');
    if (sheet && window.innerWidth < 768) {
        // ~600px shows the name, Install button, description and screenshots
        // (its height isn't known yet, the screenshots are still loading).
        requestAnimationFrame(() => {
            sheet.style.setProperty('--translateY', 'translateY(max(35px, calc(100vh - 600px)))');
        });
    }
}

// Adds the site colours to the library's window and its inner parts (each has its own styles).
function applySiteTheme(root) {
    if (!root) return;
    if (!root.querySelector('style[data-site-theme]')) {
        const theme = document.createElement('style');
        theme.dataset.siteTheme = '';
        theme.textContent = SITE_THEME;
        root.appendChild(theme);
    }
    root.querySelectorAll('*').forEach((node) => applySiteTheme(node.shadowRoot));
}

// The library's default blue buttons and light mode, changed to the site's black and white.
const SITE_THEME = `
    #pwa-install-element .install-dialog {
        --background-color: #0a0a0a !important;
        --text-color-normal: #f5f5f5 !important;
        --text-color-description: #a3a3a3 !important;
        --border-bottom-color: #262626 !important;
        --touch-header-color: #404040 !important;
        --divider-buttons-color: #262626 !important;
        --tint-color: #ffffff !important;
        --icon-how-to-color: #ffffff !important;
        --scrollbar-background-color: #171717 !important;
        --scrollbar-thumb-color: #525252 !important;
        color-scheme: dark;
    }
    .material-button {
        --text-color-primary: #000000 !important;
        --background-color-primary: #ffffff !important;
        --text-color-secondary: #ffffff !important;
        --background-color-ripple: #a3a3a3 !important;
        font-weight: 700 !important;
    }
    .material-button.primary {
        background-color: #ffffff !important;
        color: #000000 !important;
    }
    .material-button.primary .button-text { color: #000000 !important; }
    .material-button.secondary { color: #ffffff !important; }
`;
