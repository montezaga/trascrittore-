import {
  BasicPitch,
  outputToNotesPoly,
  addPitchBendsToNoteEvents,
  noteFramesToTime
} from "https://esm.sh/@spotify/basic-pitch@1.0.1";
import { Midi } from "https://esm.sh/@tonejs/midi@2.0.28";

const MODEL_URL = "https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/model/model.json";
const stato = document.getElementById("stato");

// Basic Pitch vuole audio mono a 22050 Hz
async function preparaAudio(file) {
  const buffer = await file.arrayBuffer();
  const ctx = new AudioContext();
  let decodificato;
  try {
    decodificato = await ctx.decodeAudioData(buffer);
  } catch {
    throw new Error("il file non sembra un audio leggibile (prova MP3, WAV o M4A).");
  }
  const sr = 22050;
  const offline = new OfflineAudioContext(1, Math.ceil(decodificato.duration * sr), sr);
  const src = offline.createBufferSource();
  src.buffer = decodificato;
  src.connect(offline.destination);
  src.start();
  return offline.startRendering();
}

document.getElementById("vai").addEventListener("click", async () => {
  const file = document.getElementById("file").files[0];
  if (!file) { stato.textContent = "Scegli prima un file."; return; }
  const modoBasso = document.getElementById("basso").checked;

  try {
    stato.textContent = "Preparo l'audio...";
    const audio = await preparaAudio(file);

    const frames = [], onsets = [], contours = [];
    const bp = new BasicPitch(MODEL_URL);
    await bp.evaluateModel(
      audio,
      (f, o, c) => { frames.push(...f); onsets.push(...o); contours.push(...c); },
      (p) => { stato.textContent = `Trascrizione: ${Math.round(p * 100)}%`; }
    );

    // soglie: onset 0.5, frame 0.3, durata minima 11 frame (circa 0,13 s)
    let note = noteFramesToTime(
      addPitchBendsToNoteEvents(contours, outputToNotesPoly(frames, onsets, 0.5, 0.3, 11))
    );
    if (modoBasso) note = note.filter(n => n.pitchMidi < 60);

    const midi = new Midi();
    const traccia = midi.addTrack();
    traccia.name = modoBasso ? "Basso" : "Trascrizione";
    traccia.instrument.number = modoBasso ? 33 : 0; // 33 = basso elettrico finger
    for (const n of note) {
      traccia.addNote({
        midi: n.pitchMidi,
        time: n.startTimeSeconds,
        duration: n.durationSeconds,
        velocity: Math.min(1, n.amplitude)
      });
    }

    const blob = new Blob([midi.toArray()], { type: "audio/midi" });
    const url = URL.createObjectURL(blob);
    const nome = file.name.replace(/\.[^.]+$/, "") + ".mid";
    document.getElementById("download").innerHTML = `<a href="${url}" download="${nome}">Scarica ${nome}</a>`;
    stato.textContent = `Fatto: ${note.length} note riconosciute.`;
  } catch (e) {
    console.error(e);
    stato.textContent = "Errore: " + e.message;
  }
});
