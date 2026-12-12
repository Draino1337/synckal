import { limiter } from './limit.mjs';

export function catalog({ key = process.env.YOUTUBE_API_KEY, request = fetch } = {}) {
  const perIp = limiter(8, 5000);
  const searches = limiter(5, 60000);
  return async function list(params, ip) {
    const playlist = params.get('list');
    const q = params.get('q')?.trim();
    const token = params.get('page') || '';
    if (!key) return [503, { error: 'Поиск и импорт пока не подключены. Вставь ссылки на видео.' }];
    if (token.length > 512 || (playlist ? !/^[\w-]{2,100}$/.test(playlist) : !q || q.length > 120))
      return [400, { error: 'Проверь запрос или ссылку на плейлист.' }];
    if (!perIp(ip) || (!playlist && !searches('all'))) return [429, { error: 'Слишком много запросов. Повтори через минуту.' }];
    const url = new URL('https://youtube.googleapis.com/youtube/v3/' + (playlist ? 'playlistItems' : 'search'));
    url.search = new URLSearchParams({
      part: 'snippet',
      key,
      ...(playlist ? { playlistId: playlist, maxResults: '50' } : { q, type: 'video', videoEmbeddable: 'true', maxResults: '10' }),
      ...(token ? { pageToken: token } : {}),
    }).toString();
    try {
      const res = await request(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw Error();
      const data = await res.json();
      const items = data.items.flatMap((row) => {
        const id = playlist ? row.snippet?.resourceId?.videoId : row.id?.videoId;
        const title = row.snippet?.title;
        if (!/^[\w-]{11}$/.test(id || '') || !title || ['Private video', 'Deleted video'].includes(title)) return [];
        return [
          { id, title: title.slice(0, 200), author: (row.snippet.videoOwnerChannelTitle || row.snippet.channelTitle || '').slice(0, 100) },
        ];
      });
      return [200, { items, next: data.nextPageToken || '', skipped: data.items.length - items.length }];
    } catch {
      return [502, { error: 'YouTube не вернул результаты. Попробуй позже или вставь ссылки.' }];
    }
  };
}
