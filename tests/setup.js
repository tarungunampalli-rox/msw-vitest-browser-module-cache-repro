import { http, HttpResponse } from 'msw'
import { network } from 'virtual:msw'

network.configure({
  handlers: [http.get('/api/hello', () => HttpResponse.json({ hello: 'msw' }))],
})
await network.enable()
