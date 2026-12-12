import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from './catalog.mjs';

test('поиск и страницы плейлиста, в том числе скрытые видео и отсутствие ключа', async () => {
  const search = new URLSearchParams({ q: 'котик' });
  assert.equal((await catalog({ key: '' })(search, 'a'))[0], 503);
  const list = catalog({
    key: 'fixture',
    request: async (url) => {
      if (url.pathname.endsWith('/search')) {
        assert.equal(url.searchParams.get('videoEmbeddable'), 'true');
        assert.equal(url.searchParams.get('q'), 'котик');
        return Response.json({ items: [{ id: { videoId: 'aaaaaaaaaaa' }, snippet: { title: 'Котик' } }] });
      }
      assert.equal(url.searchParams.get('pageToken'), 'next');
      return Response.json({
        items: [{ snippet: { title: 'Deleted video' } }, { snippet: { title: 'Б', resourceId: { videoId: 'bbbbbbbbbbb' } } }],
        nextPageToken: 'more',
      });
    },
  });
  assert.equal((await list(search, 'a'))[1].items[0].title, 'Котик');
  const [, page] = await list(new URLSearchParams({ list: 'PL123', page: 'next' }), 'a');
  assert.equal(page.skipped, 1);
  assert.equal(page.next, 'more');
  assert.equal(page.items[0].id, 'bbbbbbbbbbb');
});
