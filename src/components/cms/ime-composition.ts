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
