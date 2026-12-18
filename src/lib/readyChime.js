// "Plim-plom" de pedido pronto para a TV (sem arquivo de áudio).
let audioContext = null;

export function unlockReadyChime() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioContext) audioContext = new AudioContextClass();
    if (audioContext.state === "suspended") audioContext.resume();
  } catch {
    // navegador sem áudio
  }
}

// Toca as notas e devolve quanto tempo (ms) o som dura.
export function playReadyChime() {
  try {
    unlockReadyChime();
    if (!audioContext) return 0;
    const notes = [
      { freq: 1318.5, at: 0 }, // mi
      { freq: 1046.5, at: 0.45 }, // dó
      { freq: 1318.5, at: 0.9 },
      { freq: 1046.5, at: 1.35 },
    ];
    const start = audioContext.currentTime + 0.05;
    for (const note of notes) {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const t = start + note.at;
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      osc.connect(gain);
      gain.connect(audioContext.destination);
      osc.start(t);
      osc.stop(t + 0.95);
    }
    return 2400;
  } catch {
    return 0;
  }
}
