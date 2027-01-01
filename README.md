# Quran Tilawat

VoiceOver ke liye bani hui Quran sunne ki web app. Koi build step nahi: `index.html` kisi bhi static host par chalta hai.

- `data.js`: surah aur para ke naam, para ki shuruaat (Pakistani tarteeb), qari
- `search.js`: number, naam aur ayat ke alfaaz se talash
- `app.js`: player, fehrist aur mic

Audio: [everyayah.com](https://everyayah.com). Bandar Baleela: [quranicaudio.com](https://quranicaudio.com), ayaton ki timing quran.com API se (`baleela.json`). "Poora Quran download karein" har ayat ko phone ke IndexedDB mein rakhta hai; `sw.js` app ko offline kholta hai. Quran ka matan (`quran.json`): [quran-json](https://github.com/risan/quran-json), CC BY-SA 4.0.

Mic: internet ho to Safari ki apni pehchan, warna `voice/` phone ke andar hi tilawat ko huroof mein badalta hai. Model: [quran-asr-tiny](https://huggingface.co/Abdou/quran-asr-tiny) (MIT, `voice/MODEL-LICENSE`), [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 1.31.1 (MIT). `ort.wasm` aur `model.onnx` badlein to `app.js` mein un ka size aur `quran-voice-1` ka naam bhi badlein.

Android app (`android/`): is site ka khol, jis mein site ki naqal, offline mic aur Sudais ki poori tilawat andar hi hai. GitHub Actions ise banata, emulator par aazmata (`android/test.mjs`) aur release `android` mein rakhta hai. iPhone app: `ios/`.
