# Flagz

A focused flag game: one large flag, one country name, and rules you choose.

- 197 countries, in a fresh random order each round.
- Practice without a time limit, or a timed round of 5–30 minutes.
- 1, 2, 3, 5, or unlimited lives **per flag**.
- Spelling suggestions based on your input. Selecting one fills the field; confirming submits the guess.
- Tab fills the first spelling suggestion; Enter confirms. Correct answers advance automatically.
- English and Serbian names, including common alternate and former names.
- A focused game screen with only the flag, lives, answer field, and round controls.
- Skip saves an unanswered flag for the end of the round. Previous and Forward revisit flags without resetting lives or attempts.
- Give up at any time: see every missed or unanswered flag first, with red country names, followed by all correctly answered flags.
- Light and dark themes, with your choice remembered on this browser.
- A results recap and a way to practise missed flags again.

The site is static HTML, CSS, and JavaScript. Node.js 22 or later runs the local tools and tests. There are no npm dependencies, accounts, API keys, or backend services.

On short touch screens, the game adapts to the browser's visual viewport so the complete flag and answer field fit above the keyboard. Spelling suggestions use an inline row in that layout. Android Chrome is asked to resize its content for the keyboard; browsers that resize only the visual viewport use its measured height and offset. Browser address bars and keyboard/autofill toolbars remain browser-controlled; `autocomplete="off"` requests no stored-data autofill for the answer field.

## Run locally

```sh
npm ci
npm run dev
```

Open the printed address, normally `http://127.0.0.1:5173/`. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
npm test
npm run build
npm run preview
```

The production site is written to `dist/`; the preview normally uses port `4173`. To choose a different port, use `npm run dev -- --port 5174` or `npm run preview -- --port 4174`. Serve the site over HTTP; opening `index.html` as a local file will not load its JavaScript modules reliably.

## Game rules and accepted names

A confirmed wrong country costs one life. Lives are tracked separately for each flag. Repeating the same wrong answer does not cost another life. Skip moves an unanswered flag to the end without revealing its name or costing a life. Previous and Forward let you navigate visited flags; earlier guesses, remaining lives, and typed drafts are preserved. Resolved flags can be reviewed, and cannot be scored again. The timer covers the whole round and continues during feedback, navigation, and when the tab is in the background.

Skipped flags return after the other pending flags. The last unanswered flag cannot be skipped: answer it or use Give up. If you end the round before returning to saved flags, they appear among the missed flags in the results.

Correct answers immediately move to the next flag and keep focus in the answer field. Tab fills the first country suggestion without submitting a guess or spending a life. Shift+Tab and Tab without a suggestion retain normal keyboard navigation. Give up ends the round and includes unanswered flags in the review; missed flags appear before the correct ones. Use **Change rules** after a round to return to setup.

Case, accents, punctuation, and spacing do not affect matching. Both Serbian alphabets are supported. Exact names and curated aliases are accepted; fuzzy suggestions help with spelling but do not automatically score an answer. Examples include Burma / Myanmar, Czech Republic / Czechia / Czech, Turkey / Türkiye, Swaziland / Eswatini, East Timor / Timor-Leste, and Ivory Coast / Côte d’Ivoire.

`Congo` alone is ambiguous: use **Republic of the Congo** / **Congo-Brazzaville**, or **DR Congo** / **Congo-Kinshasa**. The app’s “Accepted names & aliases” panel lists every accepted spelling. The maintained source is [`src/data/countries.js`](src/data/countries.js).

The country set follows the familiar Sporcle convention: 193 UN members plus Kosovo, Palestine, Taiwan, and Vatican City. Contemporary reporting explicitly documents those four inclusions and Palestine’s addition to its Flags of the World game: [The Jewish Chronicle, 16 January 2013](https://www.thejc.com/news/israel/sporcle-makes-palestine-a-state-nabnp44y). Flagz is an independent game. Sporcle’s complete current internal alias rules were not accessible, so these aliases are curated for this game.

Name references: [UN country nomenclature](https://unstats.un.org/UNSD/mbs/countryarea.aspx), [Myanmar / Burma](https://www.un.org/en/about-us/member-states/myanmar), and [Timor-Leste / East Timor](https://metadata.un.org/skosmos/thesaurus/en/page/1006521).

## Flags and credits

All 197 SVG flags are included locally and keep their natural proportions, including Nepal, Switzerland, and Vatican City. Afghanistan deliberately uses the black-red-green tricolour familiar from geography quizzes. Syria uses the green-white-black flag with three red stars, and Kyrgyzstan uses the revised straight-ray sun design.

Artwork sources, pinned revisions, and third-party terms are in [`public/licenses/flags.txt`](public/licenses/flags.txt). The primary source is [hampusborgos/country-flags](https://github.com/hampusborgos/country-flags); the updated Syria and Kyrgyzstan artwork comes from [Flagpedia / FlagCDN](https://flagpedia.net/download/api).

The locally served Manrope font is from [Google Fonts](https://github.com/google/fonts/tree/main/ofl/manrope), under the included SIL Open Font License.

## Publish on GitHub Pages

Publication is manual. Pushing code does **not** trigger a deployment.

1. After approving the version, create or choose your GitHub repository and push the source there.
2. In the repository, open **Settings → Pages** and choose **GitHub Actions** as the source.
3. Open **Actions → Publish GitHub Pages → Run workflow**, choose the branch/version you approved, and run it.
4. The workflow tests and builds the game, then publishes `dist/`. Its deployment environment shows the final URL.

Relative asset paths support both a user site and a repository site such as `https://username.github.io/Flagz/`. No custom base URL is needed. The workflow follows [GitHub’s custom Pages workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
