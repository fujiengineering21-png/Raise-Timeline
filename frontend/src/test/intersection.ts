/** テスト用の IntersectionObserver。intersectAll() で「見える所に来た」ことにする */
const observers = new Set<StubIntersectionObserver>()

export class StubIntersectionObserver {
  readonly root = null
  readonly rootMargin: string
  readonly thresholds: readonly number[] = [0]
  private readonly callback: IntersectionObserverCallback
  private readonly targets = new Set<Element>()

  constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
    this.callback = callback
    this.rootMargin = options.rootMargin ?? '0px'
    observers.add(this)
  }

  observe(target: Element): void {
    this.targets.add(target)
  }

  unobserve(target: Element): void {
    this.targets.delete(target)
  }

  disconnect(): void {
    this.targets.clear()
    observers.delete(this)
  }

  takeRecords(): IntersectionObserverEntry[] {
    return []
  }

  trigger(): void {
    const entries = [...this.targets].map(
      (target) => ({ isIntersecting: true, target }) as IntersectionObserverEntry,
    )
    if (entries.length > 0) {
      this.callback(entries, this as unknown as IntersectionObserver)
    }
  }
}

/** 見張っている目印を、全部「見える所に来た」ことにする（下までスクロールした） */
export function intersectAll(): void {
  ;[...observers].forEach((observer) => observer.trigger())
}

/** 見張っている目印があるか（続きを読む目印が出ているか） */
export function observedCount(): number {
  return [...observers].length
}

export function resetIntersectionObservers(): void {
  observers.clear()
}
