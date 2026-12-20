// Spracherkennung über die Web Speech API (Safari: webkitSpeechRecognition), Deutsch.
import { parseSpeech } from './speech.js';

export class Voice {
  constructor() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.supported = !!SR;
    this.active = false;
    this.onActions = () => {}; this.onState = () => {}; this.onError = () => {};
    if (!SR) return;
    const r = this.rec = new SR();
    r.lang = 'de-DE';
    r.continuous = true;
    r.interimResults = false;
    r.maxAlternatives = 3;
    r.onresult = e => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (!res.isFinal) continue;
        // erste Alternative, die sich als Darts deuten lässt
        let best = null;
        for (let a = 0; a < res.length; a++) {
          const acts = parseSpeech(res[a].transcript);
          if (acts.length) { best = { acts, text: res[a].transcript }; break; }
        }
        this.onActions(best ? best.acts : [], best ? best.text : res[0].transcript);
      }
    };
    r.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.active = false; this.onState();
        this.onError('Mikrofon/Spracherkennung nicht erlaubt. Bitte in den Einstellungen freigeben (Siri muss aktiv sein).');
      } else if (e.error !== 'no-speech' && e.error !== 'aborted') this.onError('Spracherkennung: ' + e.error);
    };
    // iOS beendet die Erkennung gern nach einer Pause: solange aktiv, neu starten
    r.onend = () => { if (this.active) { try { r.start(); } catch { this.active = false; this.onState(); } } };
  }
  start() {
    if (!this.rec || this.active) return;
    try { this.rec.start(); this.active = true; } catch (e) { this.onError('Spracherkennung konnte nicht starten'); }
    this.onState();
  }
  stop() {
    if (!this.rec || !this.active) return;
    this.active = false;
    try { this.rec.stop(); } catch {}
    this.onState();
  }
}
