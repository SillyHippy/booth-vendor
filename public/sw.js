/* Booth PWA service worker — sold alerts via Web Push (Android Chrome). */
self.addEventListener('install', (event) => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  if (!event.data) return
  let data = {}
  try { data = event.data.json() } catch {
    data = { title: 'Booth', body: event.data.text() }
  }
  const origin = self.location.origin
  event.waitUntil(
    self.registration.showNotification(data.title || 'Item sold', {
      body: data.body || '',
      icon: data.icon || (origin + '/icon-192.png'),
      badge: origin + '/badge-monochrome.png',
      tag: data.tag || 'booth-sold',
      data: { url: data.url || '/admin/sold' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/admin/sold'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus()
      }
      return self.clients.openWindow(url)
    }),
  )
})
