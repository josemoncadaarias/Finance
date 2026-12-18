/**
 * One answer shared by everybody who asks for the same thing at about the
 * same time. On a save, Inicio's "Puedes gastar hoy", the widget and others
 * each asked for the same picture of the money, and each read the database
 * again (measured 2026-12-10: 332 queries after one save, each crossing the
 * native bridge on the phone).
 *
 * An answer is reused only while the data has not changed (`version`, the
 * database's change counter), the day is the same, and it is younger than
 * `SHARED_FOR_MS` - so a write somebody forgot to announce is never kept for
 * long. A failed read is not kept.
 */
export const SHARED_FOR_MS = 5000;

export class SharedRead<T> {
  private kept: { key: string; at: number; answer: Promise<T> } | null = null;
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  get(key: string, read: () => Promise<T>): Promise<T> {
    const at = this.now();
    if (this.kept && this.kept.key === key && at - this.kept.at < SHARED_FOR_MS) return this.kept.answer;
    const answer = read();
    const kept = { key, at, answer };
    this.kept = kept;
    answer.catch(() => {
      if (this.kept === kept) this.kept = null;
    });
    return answer;
  }

  /** Forgets the kept answer: the next ask reads again. */
  clear(): void {
    this.kept = null;
  }
}
