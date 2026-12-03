export class Announcer {
  enabled = false;
  broken = false;
  private finish?: () => void;
  get available() { return typeof window.speechSynthesis?.speak === 'function' && typeof window.SpeechSynthesisUtterance === 'function'; }
  get status() {
    if (!this.available) return 'Voice unavailable · text mode';
    return this.enabled ? 'Play-by-play voice on' : 'Play-by-play voice off · radio breaks still talk';
  }
  toggle() {
    this.enabled = this.available && !this.enabled;
    this.cancel();
  }
  cancel() {
    this.finish?.();
    if (this.available) window.speechSynthesis.cancel();
  }
  /** Speaks a line and resolves when it ends, is interrupted, or (if speech never reports back) times out. */
  speak(text: string, { hype = false, force = false } = {}): Promise<void> {
    if ((!this.enabled && !force) || this.broken || !this.available) return Promise.resolve();
    this.cancel();
    const line = new SpeechSynthesisUtterance(text);
    line.lang = 'en-US';
    line.rate = hype ? 1.2 : 1.1;
    line.pitch = hype ? 1.45 : 1.15;
    line.volume = 1;
    return new Promise(resolve => {
      const timeout = setTimeout(done, 1500 + text.split(/\s+/).length * 450);
      function done() { clearTimeout(timeout); resolve(); }
      const finish = () => { if (this.finish === finish) this.finish = undefined; done(); };
      this.finish = finish;
      line.onend = finish;
      line.onerror = event => {
        if (event.error !== 'interrupted' && event.error !== 'canceled') {
          this.enabled = false;
          this.broken = true;
          window.dispatchEvent(new CustomEvent('announcer-error', { detail: 'Voice playback unavailable. Announcements continue as text.' }));
        }
        finish();
      };
      window.speechSynthesis.speak(line);
    });
  }
}
