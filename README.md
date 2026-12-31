# Quran Tilawat

VoiceOver ke liye bani hui Quran sunne ki web app. Koi build step nahi: `index.html` kisi bhi static host par chalta hai.

- `data.js`: surah aur para ke naam, para ki shuruaat (Pakistani tarteeb), qari
- `search.js`: number, naam aur ayat ke alfaaz se talash
- `app.js`: player, fehrist aur mic

Audio: [everyayah.com](https://everyayah.com). Bandar Baleela: [quranicaudio.com](https://quranicaudio.com), ayaton ki timing quran.com API se (`baleela.json`). "Poora Quran download karein" har ayat ko phone ke IndexedDB mein rakhta hai; `sw.js` app ko offline kholta hai. Quran ka matan (`quran.json`): [quran-json](https://github.com/risan/quran-json), CC BY-SA 4.0.
