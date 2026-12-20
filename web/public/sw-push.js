self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = { title: "JobTrail", body: "You have a reminder due.", url: "/" };
  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === "object") {
      data = {
        title: typeof parsed.title === "string" && parsed.title ? parsed.title : "JobTrail",
        body: typeof parsed.body === "string" ? parsed.body : "",
        url: typeof parsed.url === "string" && parsed.url.startsWith("/") ? parsed.url : "/",
      };
    }
  } catch {
    data.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon.svg",
      badge: "/icon.svg",
      data: { url: data.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url;
  const targetUrl = typeof rawUrl === "string" && rawUrl.startsWith("/") ? rawUrl : "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          return client.focus().then((focused) => {
            if (focused && "navigate" in focused) {
              return focused.navigate(targetUrl);
            }
            return focused;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
