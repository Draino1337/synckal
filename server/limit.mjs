/**
 * Ограничитель частоты: burst действий сразу, дальше по одному в every мс, у каждого ключа свой счёт.
 * Храним только момент, когда запас ключа восстановится полностью.
 */
export function limiter(burst, every) {
  const fullAt = new Map();
  const take = (key, t = Date.now()) => {
    const full = Math.max(fullAt.get(key) ?? t, t);
    if (full - t > (burst - 1) * every) return false;
    fullAt.set(key, full + every);
    return true;
  };
  /** забываем тех, чей запас уже полный */
  take.sweep = (t = Date.now()) => {
    for (const [key, full] of fullAt) if (full <= t) fullAt.delete(key);
  };
  return take;
}
