# Credits and licenses

The code is under the MIT license (`LICENSE`). The game text, figures, badges, icons and screenshots are under Creative Commons Attribution 4.0 (`LICENSE-CONTENT`), to the extent copyright applies to AI-generated pictures. To give credit, name "Primordial by Kushal Raj Roy and contributors" and link to this repository. The items below that belong to others keep their own licenses.

- **three.js r128** (3D engine), MIT License. Copy: `Primordial/Web/LICENSE-three.txt`.
- **Baloo 2** and **Nunito** fonts, SIL Open Font License 1.1. Copies: `Primordial/Web/fonts/OFL-*.txt`.
- **Science content** based on Marco Fondi, *Bioinformatics of Genome Evolution: From Ancestral to Modern Metabolism*, Firenze University Press, 2011 (ISBN 978-88-6655-045-7). The game paraphrases ideas from the book; it does not reproduce its text or figures.
- Further sources are listed in the game under Field guide > Sources.
- **Music and sound effects** are made by the game itself, from the tunes in `Primordial/Web/js/music.js` and the players in `Primordial/Web/js/audio.js`. The sitar, tanpura, santur, kamancheh, ney and drums are imitations made with maths, not recordings of musicians. The tunes borrow from living traditions: the scale and a typical opening phrase of the raga Yaman, the five notes of the raga Bhupali, the tabla cycle keherwa, and the quick upper grace notes of Persian fiddle playing. They are not performances of a raga or a dastgah.
- **App icon**: a cell drawn by the game's own code, with a double helix added by a script. It stands for the new gene and isn't true to scale.
- Game design, code and art: Kushal Raj Roy.

## Pictures

The figures and badges in `Primordial/Web/assets/images/` were made with an AI image generator and supplied by the project owner. The transduction figure was later retouched to remove mitochondria and other compartments that bacteria don't have; the first version is kept in `docs/media/find-the-mistake.jpg` for the puzzle in the README. The CRISPR figure was retouched to remove a strand of DNA that ran from one bacterium into the next, and the lysogeny figure to remove two round compartments in the cell wall. In the research station figure, only the lab was generated; the family tree and the spots in the dishes were drawn by code. Known mistakes in each figure are listed in `FIGS` in `js/content.js` and shown in the game.

The story pictures were made in two ways:

- **Made with an AI image generator and supplied by the project owner (27):** the ten portraits (`cast_*.webp`), all pictures of Chapters 1 and 2, and `ch3_world`, `ch3_open` and `ch3_win`.
- **Built by code from those pictures, plus drawn and 3D-rendered shapes (69):** all other story pictures, from the rest of Chapter 3 to the ending, including the events, the genes, the map and the daily challenge. `first_day` reuses the lab from the research station figure.

The generated pictures were retouched. In several of them the round nuclei were turned into soft clouds, because bacteria have no nucleus. The "died out" picture of Chapter 1 was darkened by hand. In three pictures the old cell Grudge was replaced by the Grudge from the portrait, because its scars looked like a face. The floating food was removed from the Chapter 1 background, because the game draws it, and the bubbles from two Chapter 3 pictures, because the oxygen makers arrive later. In `ch3_win` the glow and the gene were redrawn.

Those 27 pictures came as short animations, and they also move in the game (`Primordial/Web/assets/motion/`). Every frame got the same retouches as the still picture. `ch3_win` is the exception: it uses the movement of `ch3_open`, because in its own animation the cells looked like cat's eyes and gave off bubbles that would pass for oxygen. The "died out" animation of Chapter 1 grows dark by code. Two animations are cut short: later in Gulp's portrait the food inside looks like red blood cells, and later in `ch2_loss` a curl drifts by that looks like a worm.

Two tools helped. The generated pictures were sharpened with [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (BSD 3-Clause, Copyright (c) 2021 Xintao Wang). The hand in `you_1` was rendered from the hand model in [WebXR Input Profiles](https://github.com/immersive-web/webxr-input-profiles) (MIT, Copyright (c) 2019 Amazon). Neither is part of the game.

The 3D cells, phages, giants, plants and landscapes in the simulation are drawn by code in `Primordial/Web/js/life.js` and `world.js`.
