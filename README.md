# JetPunk Autosolver

An experimental Chrome extension (Manifest V3) that automatically solves supported [JetPunk](https://www.jetpunk.com/) quizzes. It reads answers from public quiz statistics and uses the page controls to enter text or select answers. Current version: **0.39**.

![Using an autosolver on live quizzes is cheating](assets/fair-play.svg)

> [!CAUTION]
> Do not use this extension for scored attempts, records, or achievements on the live site. JetPunk can exclude results from global statistics and reserves the right to restrict account access. Other consequences are possible. [JetPunk changelog](https://www.jetpunk.com/info/jetpunk-change-log) · [JetPunk Terms of Service](https://www.jetpunk.com/terms-of-service)

## Example result

![JetPunk profile screenshot showing levels in nine languages and badges](assets/jetpunk-result.jpg)

This screenshot was supplied with the project. It shows the profile's language levels and badges. Whether the extension produced those scores or JetPunk counted them in global statistics is unverified.

## Features

- Covers all nine languages in which JetPunk awards points for **Featured Quizzes**: Dutch, English, Finnish, French, German, Italian, Polish, Portuguese, and Spanish. [JetPunk points system](https://www.jetpunk.com/explain-points)
- Handles text, picture, map, multiple-choice, and tile quizzes, among other formats. The extension may skip a quiz if the public statistics lack usable answers or the page layout has changed.
- Can build a queue from a language's front page, a featured catalogue, or a specific badge page. Use a single badge fixture to test how the extension handles a difficult achievement's quiz requirements in the local test suite.
- Use **Stop**, **Statistics**, and **Clear history** to manage the queue and its logs. Chrome stores the logs and history locally. The extension's host permission is limited to `www.jetpunk.com`.

## Install in Chrome

1. On GitHub, select **Code → Download ZIP** and extract the archive. You can also clone the repository.
2. Enter `chrome://extensions` in Chrome's address bar and turn on **Developer mode**.
3. Select **Load unpacked** and choose the extracted folder that contains `manifest.json`. Chrome will display **JetPunk Auto Quiz** in the extensions list.

![Chrome Extensions page showing Developer mode and Load unpacked](assets/chrome-load-unpacked.png)

4. Open Chrome's **Extensions** menu and pin **JetPunk Auto Quiz** to the toolbar. After updating the source files, select **Reload** on the extension's card.

![Chrome Extensions menu showing the pin button beside an example extension](assets/chrome-pin-extension.png)

The screenshots show Google's **Hello Extensions** example. They are reproduced unchanged from [Chrome for Developers](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Test locally

The Playwright test loads the unpacked extension in Chromium and intercepts JetPunk requests with local fixtures. It exercises the solver across quiz formats without submitting answers to the live site.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node --test tests/extension.test.cjs
```
