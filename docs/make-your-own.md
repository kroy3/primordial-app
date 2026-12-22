# Make your own version

Fork Primordial, change it, and get your own copy of the game at your own web address. You can do all of it in the browser, with nothing to install.

<img src="media/make-your-own.webp" width="860" alt="The first era twice. On the left the original blue ocean. On the right the same scene with a pink and orange ocean.">

The pink ocean on the right is one changed line.

## Put your copy online

1. **Fork it.** Click **Fork** at the top of [the repository](https://github.com/kroy3/primordial-app), then **Create fork**. You need a free GitHub account. The next steps are all in your fork, not in the original.
2. **Turn on Actions.** Open the **Actions** tab and click **I understand my workflows, go ahead and enable them**.
3. **Turn on Pages.** Open **Settings > Pages**. Under **Source**, choose **GitHub Actions**.
4. **Change something.** Try the first change below. Open the file, click the pencil, edit it, then click **Commit changes**.
5. **Play it.** Wait a minute or two, then open `https://YOUR-NAME.github.io/primordial-app/`, with your GitHub name in place of `YOUR-NAME`.

Every time you commit, the tests run first. If they pass, your copy is updated. If they fail, the version that already worked stays online.

## Five changes to try

The files are in `Primordial/Web/js/`. In the editor, press Ctrl+F (Command+F on a Mac) to find the text.

### 1. Change the story

In `content.js`, find `Your cells float in a warm young ocean`. Write your own opening for the first era. Keep the `<b>` and `</b>` around the bold words.

### 2. Change the color of the ocean

In `world.js`, find this:

```js
setSky('#63d3e6', '#1a7ba6', '#06304c',
```

The three colors are the top, middle and bottom of the water. For the pink ocean above, use:

```js
setSky('#ffb36b', '#c2476a', '#2b1036',
```

### 3. Change the rules

In `engine.js`, find `title: 'The Soup'`. A few lines below it is `start: 6`, the number of cells you begin with. Change it to `start: 8`.

Before you play, predict what will happen. Will the era get easier? By how much? If you have Node 22, `npm run balance -- soup` lets automated players try it many times.

<details>
<summary>What we found</summary>

<br>

Almost nothing changed. A careful automated player won 66% of its games with 6 cells and 65% with 8. Why might two extra cells not help?

</details>

### 4. Teach Dr. Phage-Bot something

The robot follows a list of rules. This one makes it speak up when your colony is nearly gone.

In `agent.js`, find `{ id: 'load', p: 6,` and add this line above it:

```js
{ id: 'tiny', p: 7, cool: 4, when: (v) => v.gen > 0 && v.n <= 3 },
```

In `content.js`, find `short: { t: 'Two turns left` and add its words above it:

```js
tiny: { t: 'Only a few cells are left. What happens to your genes if one more accident hits?' },
```

`v.n` is the number of cells, `p` is how important the rule is, and `cool` is how many turns the robot waits before saying it again.

### 5. Break it on purpose

In `content.js`, find the first `['Favor the burst', 1,` and change the `1` to `0`. Now neither answer to that question is right. Commit it, then open the **Actions** tab. The test fails, and your broken version is not published. Change it back.

## In a classroom

Each student makes one fork, so everyone ends up with a different game to share.

- **One lesson:** changes 1 and 2, then play each other's versions.
- **Two or three lessons:** each student picks a claim in the game, finds the study behind it in the field guide, and rewrites the text so it is both correct and easy to read.
- **Bioinformatics or programming courses:** change 3 or 4, with a prediction written down before running the balance test.

GitHub accounts are for people aged 13 and over. With younger students, make the changes together in one copy. A fork is public, so leave out full names and the name of the school.

## Good to know

- **You can keep your version.** The code is under the [MIT license](../LICENSE), and the text and pictures are under [CC BY 4.0](../LICENSE-CONTENT). Keep those two files and [CREDITS.md](../CREDITS.md), and say that you changed the game.
- **Made something better?** Send it back. Put it on a new branch and open a pull request. [CONTRIBUTING.md](../CONTRIBUTING.md) explains how.
- **Something in this guide didn't work?** [Tell us](https://github.com/kroy3/primordial-app/issues/new?template=bug.yml).
