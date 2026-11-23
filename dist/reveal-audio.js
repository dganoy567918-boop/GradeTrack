(() => {
  "use strict";

  // Frequency in Hz, start offset in seconds, and duration in seconds.
  const cues = {
    tick: [[440, 0, .065]],
    pass: [[523.25, 0, .16], [659.25, .18, .17], [783.99, .37, .25]],
    below: [[392, 0, .17], [329.63, .2, .26]],
    celebration: [
      [523.25, 0, .28], [659.25, .34, .26], [783.99, .68, .48],
      [659.25, 1.28, .28], [587.33, 1.63, .28], [523.25, 1.98, .7],
    ],
  };
  const celebrationPeriod = 3.1;
  const voices = new Set();
  let enabled = false;
  let context;
  let cheerBuffer;
  let cheerLoading = false;
  let celebrationTimer;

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
    voice.source.disconnect();
    voice.envelope.disconnect();
  }

  function stop() {
    clearTimeout(celebrationTimer);
    for (const voice of voices) {
      try { voice.source.stop(); } catch {}
      release(voice);
    }
  }

  function setEnabled(value) {
    enabled = value;
    if (!enabled) stop();
  }

  function canPlay() {
    return enabled && context?.state === "running" && !document.hidden;
  }

  function connect(source, envelope) {
    const voice = { source, envelope };
    voices.add(voice);
    source.connect(envelope);
    envelope.connect(context.destination);
    source.onended = () => release(voice);
  }

  function playNotes(notes, from, peak) {
    for (const [frequency, offset, duration] of notes) {
      const start = from + offset;
      const end = start + duration;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      envelope.gain.setValueAtTime(.0001, start);
      envelope.gain.exponentialRampToValueAtTime(peak, start + .012);
      envelope.gain.exponentialRampToValueAtTime(.0001, end);
      connect(oscillator, envelope);
      oscillator.start(start);
      oscillator.stop(end);
    }
  }

  function play(cue) {
    if (!canPlay()) return;
    stop();
    try {
      playNotes(cues[cue], context.currentTime, cue === "tick" ? .022 : .038);
    } catch {
      stop();
    }
  }

  async function prepareCelebration() {
    if (!enabled || !context || cheerBuffer || cheerLoading) return;
    cheerLoading = true;
    try {
      // "Yayyy! Sound Effect", supplied by the GradeTrack maintainer.
      // Reference: https://www.youtube.com/watch?v=8SoovMIylmA
      const response = await fetch("reveal-yay.mp3");
      if (response.ok) cheerBuffer = await context.decodeAudioData(await response.arrayBuffer());
    } catch {
      // The passing chime is available if the clip cannot be loaded.
    } finally {
      cheerLoading = false;
    }
  }

  function scheduleCelebrationPhrase(from) {
    if (!canPlay()) return stop();
    try {
      const start = Math.max(context.currentTime, from);
      playNotes(cues.celebration, start, .021);
      const next = start + celebrationPeriod;
      const delay = (next - context.currentTime - .08) * 1000;
      celebrationTimer = setTimeout(() => scheduleCelebrationPhrase(next), delay);
    } catch {
      stop();
    }
  }

  function celebrate() {
    if (!canPlay()) return;
    stop();
    const now = context.currentTime;
    let leadIn = .78;
    if (cheerBuffer) {
      try {
        const source = context.createBufferSource();
        const envelope = context.createGain();
        source.buffer = cheerBuffer;
        envelope.gain.value = .23;
        connect(source, envelope);
        source.start(now);
        leadIn = cheerBuffer.duration + .15;
      } catch {
        play("pass");
      }
    } else {
      play("pass");
    }
    scheduleCelebrationPhrase(now + leadIn);
  }

  window.GradeTrackRevealAudio = { setEnabled, unlock, play, prepareCelebration, celebrate, stop };
})();
