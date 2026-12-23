type Observed = { callback: IntersectionObserverCallback; target: Element };

const observed = new Set<Observed>();

/** jsdom no trae `IntersectionObserver`: aquí nada entra a la vista hasta que la prueba lo dice. */
export class FakeIntersectionObserver {
  private entry: Observed | undefined;
  constructor(private callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.entry = { callback: this.callback, target };
    observed.add(this.entry);
  }
  disconnect() {
    if (this.entry) observed.delete(this.entry);
  }
}

/** Lo observado entra a la vista, como al desplazarse hasta ahí. */
export function scrollToObserved() {
  for (const { callback, target } of Array.from(observed)) {
    callback(
      [{ isIntersecting: true, target } as unknown as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
  }
}
