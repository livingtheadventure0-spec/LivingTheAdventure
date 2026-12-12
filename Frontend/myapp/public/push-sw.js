// Shows booking notifications, also when the website is closed, and opens the
// right page when one is tapped. It does not cache or change any page.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
    let message = {};
    try {
        message = event.data?.json()?.data || {};
    } catch {
        /* show the default text below */
    }
    event.waitUntil(self.registration.showNotification(message.title || "Living The Adventure", {
        body: message.body || "You have an update about your trip.",
        icon: "/icons/icon-192.png",
        tag: message.tag || undefined,
        data: { url: message.url || "/profile" },
    }));
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const target = new URL(event.notification.data?.url || "/profile", self.location.origin);
    // Only ever open this website.
    const url = target.origin === self.location.origin ? target.href : self.location.origin;
    event.waitUntil((async () => {
        const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const page of pages) {
            try {
                await page.focus();
                await page.navigate(url);
                return;
            } catch {
                /* that tab can't be reused: try the next one */
            }
        }
        await self.clients.openWindow(url);
    })());
});
