# Contributing to Primordial

Thanks for helping. Small changes are welcome without asking first. For a new chapter, a rule change or a new library, open an [idea](https://github.com/kroy3/primordial-app/issues/new?template=idea.yml) before you build it, so you don't spend time on something that won't fit.

## Your first change

1. Install [Node 22](https://nodejs.org), fork the repository and create a branch.
2. Run `npm start` and open <http://localhost:8000>.
3. Edit a file and reload the page. There is no build step. If an old version keeps appearing, turn on "Disable cache" and "Bypass for network" (Application > Service workers) in the browser's developer tools.
4. Run `npm test`. It needs no packages. Then run `npm run format`.
5. Open a pull request. The same tests run there.

Settings > **Open every chapter** in the game lets you jump to the part you are changing.

## Recipes

All paths are inside `Primordial/Web/`.

**Fix or simplify text.** Almost all of it is in `js/content.js`. Aim for short sentences a 9-year-old can follow. Explain a technical word the first time it appears.

**Correct the science.** Change the text in `js/content.js` and link the study in your pull request. If a claim is too simple to be fully true, say so in the field guide.

**Change a phage dilemma.** Edit the chapter's entry in `CASE` in `js/content.js`. Each has two versions (`v`) with two strategies. The conditions should change which one is right, and the wrong one needs an explanation. The tests check all of this.

**Teach Dr. Phage-Bot something.** Add a rule to `RULES` in `js/agent.js` and its words to `BOT` in `js/content.js`. It asks questions and doesn't name the best button, except on the easiest level. Every rule must fire in simulated games.

**Change the odds or rules.** Edit `js/engine.js`, then run `npm run balance -- soup` before and after. The chapter names are `soup`, `swap`, `nitro`, `oxygen`, `merger`, `together`, `land` and `today`. Put both results in your pull request. Constantly pressing one button shouldn't beat a sensible plan.

**Change the first minutes.** The opening story and the guide in the first game are in `js/first.js`. Assume that the player has never heard of genes: one new idea per tap, at most 25 words. The tests play the first game hundreds of times. Following the guide has to win at least 95% of them.

**Change the story.** The gossip, rumors and cliffhangers are in `js/chapters.js`. Lines have at most 25 words, lines during the game at most 9. A cell may be wrong, but the `truth` line has to be right.

**Change the music.** The tunes, chords and players of each chapter are in `js/music.js`, written as `step:length`. 0 is the home note, and a bar has 16 sixteenths. Keep the three notes that Chapter 1 begins with, because they return in every chapter. The tests check bar lengths, clashes and the range of each instrument, but only your ears can tell if it's beautiful. How the instruments sound is in `js/audio.js`.

**Add a story picture.** Save it as WebP, 1280 by 720 and under 120 KB, in `assets/images/`. Add its name to `PICS` in `js/chapters.js` with alt text, and to the list in `sw.js`. If you replace a picture that moves, take its name out of `MOTION` too. Look for mistakes first: bacteria have no nucleus, and there were no fish or plants before Chapter 7.

**Replace a lab picture.** Put it in `assets/images/`, then update `FIGS` in `js/content.js`, including the labels and what the picture gets wrong. Say who made it and under which license.

**Add a file.** List it in `sw.js`, under `CORE` if the game can't start without it and under `EXTRA` if it can. A listed file that doesn't exist breaks offline play.

## Ground rules

- **No network requests, trackers or CDNs.** The game must work offline.
- **Keep `engine.js` and `agent.js` free of screen code**, and don't use `Math.random` in them. The same seed must give the same game.
- **Keep saved games working.** Players' progress is stored under `primordial.v2`.
- **Keep the formatting consistent.** Run `npm run format` before you commit. It downloads Prettier the first time. The settings are in `.prettierrc`.
- **AI tools are fine**, but you are responsible for what you submit. Test it, and check every scientific claim against its source.

## Licensing

By contributing, you agree that your code is released under the [MIT license](LICENSE) and your text and pictures under [CC BY 4.0](LICENSE-CONTENT). Only submit work you have the right to share.

Please follow the [code of conduct](CODE_OF_CONDUCT.md).
