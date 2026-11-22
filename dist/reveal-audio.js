(() => {
  "use strict";

  // Frequency in Hz, start offset in seconds, and duration in seconds.
  const cues = {
    tick: [[440, 0, .065]],
    pass: [[523.25, 0, .16], [659.25, .18, .17], [783.99, .37, .25]],
    below: [[392, 0, .17], [329.63, .2, .26]],
  };
  const voices = new Set();
  let enabled = false;
  let context;

  function unlock() {
    if (!enabled) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!context && AudioContext) context = new AudioContext();
      if (context && context.state !== "running") context.resume().catch(() => {});
    } catch {
      // The visual reveal works independently of audio availability.
    }
  }

  function release(voice) {
    if (!voices.delete(voice)) return;
    voice.oscillator.disconnect();
    voice.envelope.disconnect();
  }

  function stop() {
    for (const voice of voices) {
      try { voice.oscillator.stop(); } catch {}
      release(voice);
    }
  }

  function setEnabled(value) {
    enabled = value;
    if (enabled) unlock();
    else stop();
  }

  function play(cue) {
    if (!enabled || context?.state !== "running" || document.hidden) return;
    stop();
    try {
      const now = context.currentTime;
      for (const [frequency, offset, duration] of cues[cue]) {
        const start = now + offset;
        const end = start + duration;
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        const voice = { oscillator, envelope };
        voices.add(voice);
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        envelope.gain.setValueAtTime(.0001, start);
        envelope.gain.exponentialRampToValueAtTime(cue === "tick" ? .022 : .038, start + .012);
        envelope.gain.exponentialRampToValueAtTime(.0001, end);
        oscillator.connect(envelope);
        envelope.connect(context.destination);
        oscillator.onended = () => release(voice);
        oscillator.start(start);
        oscillator.stop(end);
      }
    } catch {
      stop();
    }
  }

  window.GradeTrackRevealAudio = { setEnabled, unlock, play, stop };
})();
