/** Safari may confirm an IME candidate with isComposing=false or keyCode=229. */
export class ImeComposition {
  active = false;
  settling = false;
  private version = 0;

  start() {
    this.active = true;
    this.settling = false;
    this.version++;
  }

  end() {
    this.active = false;
    this.settling = true;
    return ++this.version;
  }

  finish(version: number) {
    if (version !== this.version || this.active) return false;
    this.settling = false;
    return true;
  }

  cancel() {
    this.active = false;
    this.settling = false;
    this.version++;
  }

  blocks(event: { key?: string; isComposing?: boolean; keyCode?: number }) {
    return (
      this.active || this.settling || event.isComposing || event.keyCode === 229
    );
  }

  trailingEnter(event: {
    key?: string;
    isComposing?: boolean;
    keyCode?: number;
  }) {
    return (
      !this.active &&
      this.settling &&
      event.key === 'Enter' &&
      !event.isComposing &&
      event.keyCode !== 229
    );
  }
}

/** What a composition closed, kept until that composition has settled. */
export class ImeHeld<T> {
  private value: T | null = null;

  /** A composition that starts before the last one settled keeps its value. */
  keep(value: T | null) {
    this.value = value ?? this.value;
  }

  take() {
    const value = this.value;
    this.value = null;
    return value;
  }
}
