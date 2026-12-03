export class Announcer {
  enabled = false;
  get available() { return typeof window.speechSynthesis?.speak === 'function' && typeof window.SpeechSynthesisUtterance === 'function'; }
  get status() {
    if (!this.available) return 'Voice unavailable · text mode';
    return this.enabled ? 'Voice on · browser voice' : 'Voice off · text mode';
  }
  toggle() {
    this.enabled = this.available && !this.enabled;
    this.cancel();
  }
  cancel() { if (this.available) window.speechSynthesis.cancel(); }
  speak(text: string) {
    if (!this.enabled || !this.available) return;
    this.cancel();
    const line = new SpeechSynthesisUtterance(text);
    line.lang = 'en-US';
    line.rate = 1.1;
    line.pitch = 1.15;
    line.onerror = event => {
      if (event.error !== 'interrupted' && event.error !== 'canceled') {
        this.enabled = false;
        window.dispatchEvent(new CustomEvent('announcer-error', { detail: 'Voice playback unavailable. Announcements continue as text.' }));
      }
    };
    window.speechSynthesis.speak(line);
  }
}
