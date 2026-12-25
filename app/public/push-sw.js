// Importado pelo service worker gerado (vite.config.ts › workbox.importScripts): mostra os avisos e, ao tocar,
// abre o app na tela do aviso (?ir=treino, peso, compras…).
self.addEventListener('push', (event) => {
  let dados = {}
  try {
    dados = event.data ? event.data.json() : {}
  } catch {
    dados = { corpo: event.data ? event.data.text() : '' }
  }
  const n = dados.notification || {}
  event.waitUntil(
    self.registration.showNotification(n.title || dados.titulo || 'Homefitness', {
      body: n.body || dados.corpo || '',
      tag: n.tag || dados.tag,
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      lang: 'pt-BR',
      data: { destino: dados.destino || 'hoje' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino = (event.notification.data && event.notification.data.destino) || 'hoje'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      const aberta = janelas.find((j) => j.url.startsWith(self.registration.scope) && 'focus' in j)
      // Com o app aberto não recarrega: só troca de tela, para não perder um treino em andamento.
      if (aberta) return aberta.focus().then((j) => (j || aberta).postMessage({ ir: destino }))
      return self.clients.openWindow(self.registration.scope + '?ir=' + destino)
    }),
  )
})
