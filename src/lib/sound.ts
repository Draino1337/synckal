let audio: AudioContext | null = null;
let due = false;

/** Две тихие ноты, как в приставке: пришло сообщение. */
export function chime() {
  try {
    audio ??= new AudioContext();
    // До первого нажатия на страницу браузер звук не даёт. Ноты впрок не ставим: иначе они прозвучали бы все разом
    if (audio.state !== 'running') {
      due = true;
      audio.resume().then(() => {
        if (!due) return;
        due = false;
        chime();
      });
      return;
    }
    [660, 990].forEach((hz, i) => {
      const at = audio!.currentTime + i * 0.075;
      const tone = audio!.createOscillator();
      const gain = audio!.createGain();
      tone.type = 'triangle';
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.09, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
      tone.connect(gain).connect(audio!.destination);
      tone.start(at);
      tone.stop(at + 0.22);
    });
  } catch {
    /* звука нет — не страшно */
  }
}
