# Fonts

The files are as their makers released them, only under a shorter name. Each folder
has the font's own license, the SIL Open Font License 1.1 in all of them. Where a maker
offers a variable file for the web (`.woff2`), it is that one. Otherwise it is the
variable `.ttf`: changing its form ourselves would no longer be the maker's file.
There are no italics: the browser slants the letters.

Atkinson Hyperlegible Next and Mono, Lexend and Nunito have no numbered releases. For
those the version is a commit in the maker's repository.

`src/theme/fonts.test.ts` checks this table against the files. After a font is
exchanged, `shasum -a 256 fonts/*/*` gives the new values.

| File | Version | From | SHA-256 |
|---|---|---|---|
| atkinson/AtkinsonHyperlegibleNext.woff2 | 7925f50f649b3813257faf2f4c0b381011f434f1 | https://github.com/googlefonts/atkinson-hyperlegible-next, `fonts/webfonts/AtkinsonHyperlegibleNext[wght].woff2` | abde1ad5cf78b9ac575ef90d991f2e9101eb0b3b6668bde9a00e2e1e27d99afd |
| atkinson-mono/AtkinsonHyperlegibleMono.woff2 | 154d50362016cc3e873eb21d242cd0772384c8f9 | https://github.com/googlefonts/atkinson-hyperlegible-next-mono, `fonts/webfonts/AtkinsonHyperlegibleMono[wght].woff2` | 4cf41c5cacdb2e98311929f3a482e95b2299ca34e6f389e8968a9075e355d58a |
| inter/InterVariable.woff2 | 4.1 | https://github.com/rsms/inter/releases/tag/v4.1, Inter-4.1.zip, `web/InterVariable.woff2` | 693b77d4f32ee9b8bfc995589b5fad5e99adf2832738661f5402f9978429a8e3 |
| jetbrains-mono/JetBrainsMono.ttf | 2.304 | https://github.com/JetBrains/JetBrainsMono/releases/tag/v2.304, JetBrainsMono-2.304.zip, `fonts/variable/JetBrainsMono[wght].ttf` | 662a196d58f1183bf2d77428b6d5283fe3f45161ab021bea4036bc98e5cac016 |
| lexend/Lexend.ttf | 7894f02b2e7eabc48595f1d4eff3b17b48c6e651 | https://github.com/googlefonts/lexend, `fonts/lexend/variable/Lexend[HEXP,wght].ttf` | e59ed08278bad676e9ee6a4c1761b118775d7ed21e9e87fc3d5fec9721579743 |
| literata/Literata.woff2 | 3.103 | https://github.com/googlefonts/literata/releases/tag/3.103, 3.103.zip, `fonts/webfonts/Literata[opsz,wght].woff2` | 5e50643479bee69e0204164602f830502b0db42bbc29da83edc9980df17e34df |
| nunito/Nunito.ttf | 8c6a9bb9732545b9ed53f29ec5e1ab0ff53c4e6f | https://github.com/googlefonts/nunito, `fonts/variable/Nunito[wght].ttf` | bb55a5ca5c2042335b3991af27c4d0705d0ef41cac6164ac737fd8f2a1e85207 |
| shantell-sans/ShantellSans.woff2 | 1.011 | https://github.com/arrowtype/shantell-sans/releases/tag/1.011, Shantell_Sans_1.011.zip, `Shantell Sans 1.011/Web/ShantellSans[BNCE,INFM,SPAC,ital,wght].woff2` | 1473f076cf7ab16865ba2337841776cd67db4744f7bac3b4c36508a0a083dfa7 |
