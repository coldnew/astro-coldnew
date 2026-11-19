type ImeKey = { key?: string; isComposing?: boolean; keyCode?: number };

/** Safari may confirm an IME candidate with isComposing=false or keyCode=229. */
export class ImeComposition {
  active = false;
  settling = false;
  private version = 0;
  /** An IME key drove the current composition. */
  private keyed = false;
  /** The composition that just ended was driven by keys. */
  private confirming = false;

  /**
   * A key press. One the IME handles (229, isComposing, or any key while
   * composing; Safari's first one comes before compositionstart) means the
   * IME may still confirm with an Enter after compositionend.
   */
  press(event: ImeKey) {
    if (this.active || event.isComposing || event.keyCode === 229)
      this.keyed = true;
  }

  start() {
    this.active = true;
    this.settling = false;
    this.version++;
  }

  end() {
    this.active = false;
    this.settling = true;
    this.confirming = this.keyed;
    this.keyed = false;
    return ++this.version;
  }

  finish(version: number) {
    if (version !== this.version || this.active) return false;
    this.settling = false;
    this.confirming = false;
    return true;
  }

  cancel() {
    this.active = false;
    this.settling = false;
    this.keyed = false;
    this.confirming = false;
    this.version++;
  }

  /**
   * Keys the editor must leave to the IME. After a composition no key drove
   * (dictation, handwriting picked by tap, text inserted by automation),
   * there is no confirming key to wait for: the next key is the user's own.
   */
  blocks(event: ImeKey) {
    return (
      this.active ||
      (this.settling && this.confirming) ||
      event.isComposing ||
      event.keyCode === 229
    );
  }

  trailingEnter(event: ImeKey) {
    return (
      !this.active &&
      this.settling &&
      this.confirming &&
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
