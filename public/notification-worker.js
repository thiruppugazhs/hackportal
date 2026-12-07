/* Only handles notification display/clicks. Intentionally does not cache or intercept requests. */
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = event.notification.data?.path;
  const destination = /^\/(admin|judge|participant)\/announcements$/.test(path || '') ? path : '/';
  event.waitUntil(self.clients.openWindow(destination));
});
