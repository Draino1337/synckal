import crypto from 'node:crypto';

// Открытая вкладка может вернуть снимок при потере временного диска.
// Идентификаторы участников остаются внутри зашифрованного сообщения.
export function recovery(secret) {
  if (!secret) return null;
  const key = crypto.createHash('sha256').update(secret).digest();
  return {
    seal(state) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(JSON.stringify(state)), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
    },
    read(value, id, now, ttl) {
      if (typeof value !== 'string') return null;
      try {
        const bytes = Buffer.from(value, 'base64url');
        const cipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
        cipher.setAuthTag(bytes.subarray(12, 28));
        const state = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
        return state.id === id && now >= state.emptySince && now - state.emptySince < ttl ? state : null;
      } catch {
        return null;
      }
    },
  };
}
