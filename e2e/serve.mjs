import { createServer } from '../server/index.mjs';
const { server } = await createServer({
  store: { load: async () => [], put() {} },
  metadata: async (title) => ({ title, author: '' }),
  lookup: async (params) => [200, { items: [{ id: params.has('q') ? 'sssssssssss' : 'ppppppppppp', title: 'Результат', author: 'Канал' }] }],
  info: async () => ({ sponsor: [], chapters: [], storyboard: null, likes: null, dislikes: null, views: null }),
});
server.listen(process.env.E2E_PORT || 39561, '127.0.0.1');
