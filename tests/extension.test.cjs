const assert = require("node:assert/strict");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { chromium } = require("playwright");

const origin = "https://www.jetpunk.com";
const directory = path.resolve(__dirname, "..");
const fixturePath = name => (name === "oldwest" ? "/user-quizzes/216055/" : "/quizzes/") + name;
const link = name => '<a href="' + fixturePath(name) + (name === "oldwest" ? "?badge=us-history#section" : "") + '">' + name + '</a>';
const image = (name, size = "450") => '<img src="/img/user-img/00/' + name + "-" + size + '.webp">';
const input = '<div id="answer-box-holder"><input type="search" id="txt-answer-box"></div>';
const remaining = n => '<span id="num-remaining">' + n + '</span>';
const option = (id, value, cls = "grid-item") => '<button class="' + cls + '" data-id="' + id + '">' + value + '</button>';
const choice = (id, value) => '<button class="choice-button active" data-choice="' + id +
  '"><span class="choice-text">' + value + '</span></button>';
const bubble = (id, value) => option(id, value, "answer-bubble active");
const hint = (value, first = false) => '<div class="hint-holder' + (first ? " first" : "") +
  '"><div class="hint">' + value + '</div></div>';
const question = (id, title, ...choices) => '<div class="question" data-answer="' + id +
  '"><div class="question-text">' + title + '</div>' + choices.join("") + '</div>';
const tile = (id, value) => '<button class="ts-tile" data-tile="' + id + '">' + value + '</button>';
const tilePage = (id, title, ...tiles) => '<div class="ts-question' + (id === "1" ? " selected-question" : "") +
  '"' + (id === "1" ? "" : " hidden") + '><div class="question-text">' + title + '</div>' + tiles.join("") +
  '<button class="btn-next">Weiter</button></div>';
const statMarker = '<div class="stat-correct"><span class="pct">70%</span></div>';
const statsTable = ({ headers, rows }) => '<div class="scroller"><table><tr>' +
  [...headers, "% Correct", "Your %"].map((value, index) => '<th data-col="' + index + '">' + value + '</th>').join("") +
  '</tr>' + rows.map(row => '<tr>' + [...row, statMarker, statMarker].map(value => '<td>' + value + '</td>').join("") + '</tr>').join("") +
  '</table></div>';

function game(name, data) {
  const { board = "", controls = "", total = 2, language = "en", previous = "", featured = true,
    showPoints = true, options = [], answers = [], mark = "", multiAnswer = false,
    rejectWrong = false, startLabel = "Começar o Quiz", onStart = "",
    savePoints = false, instructions = "", finishDelay = 0 } = data;
  return '<!doctype html><html lang="' + language + '"><style>' +
    '.hint-holder:not(.first){display:none} svg{width:200px;height:100px} img{width:14px;height:14px}' +
    '</style><input id="global-search" type="search" placeholder="Pesquisar quizzes ou usuários">' +
    '<main class="quiz-container pre-quiz"><h1>' + name + '</h1>' +
    '<p class="instructions">' + instructions + '</p>' +
    (featured ? '<span class="featured-holder">Quiz em destaque</span>' : "") +
    '<div id="best-score-msg">' + previous + '</div><a href="' + fixturePath(name) + '/stats">Stats</a>' +
    '<button id="start-button">' + startLabel + '</button><div id="quiz-controls-holder" hidden>' +
    '<div id="num-guessed">0</div>' + controls + '</div><div id="grid">' + board + '</div>' +
    '<div id="post-game-boxes" hidden><div id="stat-box"><span class="user-score"></span>/' +
    '<span class="num-answers"></span></div><div id="points-box"></div></div></main><script>' +
    'let count=0, expected=' + JSON.stringify(answers) + ', allowed=' + JSON.stringify(options) + ';' +
    'const get=id=>document.getElementById(id);' +
    (savePoints ? 'if(sessionStorage.getItem("persisted-points")) get("best-score-msg").textContent="5 / 5 points";' : "") +
    'const started=get("start-button"); const controls=get("quiz-controls-holder");' +
    'started.onclick=()=>{started.hidden=true;controls.hidden=false;sessionStorage.setItem(' + JSON.stringify(name) + ',"started");' +
    onStart + '};' +
    'function finish(){controls.hidden=true;get("post-game-boxes").hidden=false;' +
    'document.querySelector(".user-score").textContent=count;document.querySelector(".num-answers").textContent=' + total + ';' +
    (showPoints ? 'get("points-box").textContent="You have earned "+(count===' + total + '?5:0)+" of 5 points";' : "") +
    (savePoints ? 'if(count===' + total + ')sessionStorage.setItem("persisted-points","5");' : "") +
    '}' +
    'function correct(){count++;get("num-guessed").textContent=count;' +
    'if(get("num-remaining")) get("num-remaining").textContent=' + total + '-count;' +
    'if(count===' + total + '&&!document.querySelector(".finish-mc,.finish-tile"))setTimeout(finish,' + finishDelay + ');}' +
    'get("global-search").addEventListener("input",()=>sessionStorage.setItem("wrong-input","yes"));' +
    'get("txt-answer-box")?.addEventListener("input",event=>{const value=event.target.value; if(!value)return;' +
    'const i=expected.indexOf(value);' +
    'if(i<0||(' + Boolean(mark) + '&&i!==0)){' + (rejectWrong ? 'finish();' : '') + 'return;}' +
    'event.target.value="";expected.splice(i,1);' +
    (mark ? 'const highlights=[...document.querySelectorAll(".answer-display")];' +
      'const current=highlights.findIndex(el=>el.classList.contains("highlighted"));' +
      'highlights[current].classList.remove("highlighted");highlights[current+1]?.classList.add("highlighted");' : "") +
    'correct();' + (multiAnswer ? 'while(expected.includes(value)){expected.splice(expected.indexOf(value),1);correct();}' : '') + '});' +
    'document.querySelectorAll(".choice-button,.grid-item,.map-answer,svg path").forEach(button=>button.addEventListener("click",()=>{' +
    'const id=button.dataset.choice||button.dataset.id||button.id;if(!allowed.includes(id)){finish();return;}' +
    'allowed=allowed.filter(item=>item!==id);button.classList.remove("map-active-answer");' +
    'const highlighted=document.querySelector(".map-highlight");if(highlighted){highlighted.classList.remove("map-highlight");' +
    'highlighted.nextElementSibling?.classList.add("map-highlight");}' +
    'const header=get("map-header-text");if(header&&allowed.length)header.textContent=allowed[0]==="TX"?"Texas":"California";correct();}));' +
    'document.querySelectorAll(".answer-bubble").forEach(button=>button.onclick=()=>{' +
    'if(allowed[0]!==button.dataset.id){finish();return;} allowed.shift();button.classList.remove("active");' +
    'const active=document.querySelector(".hint-holder.first");active.classList.remove("first");' +
    'active.nextElementSibling?.classList.add("first");correct();});' +
    'document.querySelectorAll(".ts-tile").forEach(el=>el.onclick=()=>{if(allowed.includes(el.dataset.tile)){correct();}' +
    'else{count--;} el.classList.toggle("tile-selected");});' +
    'document.querySelectorAll(".btn-next").forEach(button=>button.onclick=()=>{const q=button.closest(".ts-question");' +
    'q.hidden=true;q.nextElementSibling.hidden=false;});' +
    'document.querySelector(".finish-mc,.finish-tile")?.addEventListener("click",finish);</script>';
}

const stats = (headers, rows) => ({ headers, rows });
const cases = {
  numeric: {
    controls: input, language: "es", startLabel: "Empezar la prueba", answers: ["1", "2"], stats: stats(["#"], [["1"], ["2"]])
  },
  months: {
    controls: input, language: "pt", answers: ["Janeiro", "Fevereiro"], stats: stats(["Mês"], [["Janeiro"], ["Fevereiro"]])
  },
  oldwest: {
    controls: input, multiAnswer: true, rejectWrong: true, answers: ["Eureka", "Eureka"],
    board: '<table class="block"><tr><td class="gx1">Population</td><td class="gx1">City</td><td class="gx1">State</td></tr>' +
      '<tr><td>4,207</td><td class="answer-display"></td><td>Nevada</td></tr>' +
      '<tr><td>2,639</td><td class="answer-display"></td><td>California</td></tr></table>',
    stats: stats(["Population", "City", ""], [["4,207", "The {Eureka} City", "Nevada"], ["2,639", "Eureka", "California"]])
  },
  ordered: {
    controls: input, mark: "highlighted", answers: ["Lima", "Lima"],
    board: '<table><tr><td>Country A</td><td class="answer-display highlighted"></td></tr>' +
      '<tr><td>Country B</td><td class="answer-display"></td></tr></table>',
    stats: stats(["País", "Capital"], [["Country B", "Lima"], ["Country A", "{Lima}"]])
  },
  picture: {
    controls: input, answers: ["France", "Spain"], board: '<div id="photo-grid">' + image("flag-fr") + image("flag-es") + '</div>',
    stats: stats(["Picture", "Response"], [[image("flag-fr", "pl"), "France"], [image("flag-es", "pl"), "Spain"]])
  },
  "ordered-picture": {
    controls: input, mark: "highlighted", rejectWrong: true, answers: ["France", "Spain"],
    board: '<div id="photo-grid"><div class="photo-holder scroll-target-fr">' + image("flag-fr") +
      '</div><div class="photo-holder scroll-target-es">' + image("flag-es") +
      '</div><div class="answer-holder"><div class="answer-display highlighted" data-answer="fr"></div></div>' +
      '<div class="answer-holder"><div class="answer-display" data-answer="es"></div></div></div>',
    stats: stats(["Imagem", "Resposta"], [[image("flag-es", "pl"), "Spain"], [image("flag-fr", "pl"), "France"]])
  },
  click: {
    controls: remaining(2), options: ["c", "a"], finishDelay: 650,
    board: '<div class="click-pane">' + hint("Pencil", true) + hint("Window") +
      bubble("a", "Fenêtre") + bubble("b", "Livre") + bubble("c", "Crayon") + '</div>',
    stats: stats(["Hint", "Answer"], [["Window", "Fenêtre"], ["Pencil", "Crayon"]])
  },
  "click-picture": {
    controls: remaining(2), options: ["b", "a"],
    board: '<div class="click-pane">' + hint(image("painting-1"), true) + hint(image("painting-2")) +
      bubble("a", "Claude Monet") + bubble("b", "Frida Kahlo") + '</div>',
    stats: stats(["Hint", "Answer"], [
      [image("painting-2", "pl"), "Claude Monet"], [image("painting-1", "235"), "Frida Kahlo"]
    ])
  },
  choice: {
    controls: '<button class="finish-mc">Finish</button>', options: ["b", "d"],
    board: question(1, "1. Quel drapeau ?", choice("a", image("flag-ks")), choice("b", image("flag-fr"))) +
      question(2, "2. How many holes?", choice("c", "4"), choice("d", "3")),
    stats: stats(["Question", "Réponse"], [["How many holes?", "3"], ["Quel drapeau ?", image("flag-fr", "235")]])
  },
  tiles: {
    controls: '<button class="finish-tile">Terminer</button>', options: ["a", "d"],
    board: tilePage("1", "Capitales", tile("a", "Paris"), tile("b", "Toronto")) +
      tilePage("2", "Flag", tile("c", image("flag-fr")), tile("d", image("flag-es"))),
    stats: stats(["Question", "Tuile", "Sélectionner"], [
      ["Flag", image("flag-es", "235"), "Oui"], ["Capitales", "Toronto", "Non"],
      ["Capitales", "Paris", "Oui"], ["Flag", image("flag-fr", "235"), "Non"]
    ])
  },
  sudden: {
    controls: remaining(2), options: ["a", "c"],
    board: option("a", "Lee<br>played") + option("b", "False") + option("c", image("bear")),
    stats: stats(["Answer"], [[image("bear", "235")], ["Lee<br>played"]])
  },
  "sudden-repeated": {
    controls: remaining(2), options: ["a", "c"],
    board: option("a", image("same")) + option("b", image("same")) + option("c", image("bear")),
    stats: stats(["Answer"], [[image("same", "235")], [image("bear", "235")]]),
    statsBoard: '<div id="grid">' +
      '<div class="grid-item quiz-stats-answer" data-id="a" style="background-color:#20df25 !important"></div>' +
      '<div class="grid-item quiz-stats-answer" data-id="b" style="opacity:0.5 !important"></div>' +
      '<div class="grid-item quiz-stats-answer" data-id="c" style="background-color:#38c71c !important"></div></div>'
  },
  memory: {
    controls: remaining(2), options: ["a", "c"],
    board: option("a", '<img class="pic1" src="/img/user-img/00/fish-450.webp"><img hidden src="/img/empty.webp">') +
      option("b", '<img class="pic1" src="/img/empty.webp">') + option("c", '<img class="pic1" src="/img/user-img/00/fish-450.webp">'),
    stats: stats(["Answer"], [[image("fish", "pl")], [image("fish", "pl")]])
  },
  point: {
    controls: '<div id="clicks-left">2</div>', options: ["b", "c"],
    board: option("a", "Low") + option("b", "Top") + option("c", "Other"),
    stats: stats(["Resposta", "Pontos", "Explicação"], [["Low", "-5", "a"], ["Other", "8", "c"], ["Top", "17", "b"]])
  },
  "image-point": {
    controls: '<div id="clicks-left">2</div>', options: ["b", "c"],
    board: option("a", '<img src="/img/quiz-img/world-map/world-0-0.webp">') +
      option("b", '<img src="/img/quiz-img/world-map/world-0-1.webp">') +
      option("c", '<img src="/img/quiz-img/world-map/world-0-2.webp">'),
    stats: stats(["Answer", "Points"], [
      ['<img src="/img/quiz-img/world-map/world-0-0.webp">', "2"],
      ['<img src="/img/quiz-img/world-map/world-0-2.webp">', "12"],
      ['<img src="/img/quiz-img/world-map/world-0-1.webp">', "8"]
    ])
  },
  map: {
    controls: remaining(2), options: ["fr", "fk"],
    board: option("fr", "France", "map-answer map-active-answer") +
      option("fk", "Falkland Islands (UK)", "map-answer map-active-answer") +
      '<svg viewBox="0 0 100 40"><path id="fr" class="map-highlight" d="M0 0H40V40H0Z"/><path id="fk" d="M50 0H90V40H50Z"/></svg>',
    stats: stats(["Answer"], [["France"], ["Falkland Islands (UK)"]])
  },
  "letter-map": {
    controls: remaining(2), options: ["c", "p"], language: "pt",
    instructions: "Em um minuto, você consegue associar cada letra com os países que começam com ela?",
    board: option("c", "C", "map-answer map-active-answer") + option("p", "P", "map-answer map-active-answer") +
      '<svg viewBox="0 0 100 40"><path id="ca" class="map-highlight" d="M0 0H40V40H0Z"/><path id="pt" d="M50 0H90V40H50Z"/></svg>',
    stats: stats(["Resposta"], [["C"], ["P"]])
  },
  "reverse-map": {
    controls: remaining(2), options: ["CA", "TX"],
    board: '<div id="map-header-text">California</div><svg viewBox="0 0 100 40">' +
      '<path class="map-clickable" id="CA" d="M0 0H40V40H0Z"/><path class="map-clickable" id="TX" d="M50 0H90V40H50Z"/></svg>',
    stats: stats(["Answer"], [["California"], ["Texas"], ["New York"], ["Virginia"]])
  },
  guest: {
    controls: input, total: 5, showPoints: false, answers: ["1", "2", "3", "4", "5"],
    stats: stats(["Answer"], [["1"], ["2"], ["3"], ["4"], ["5"]])
  },
  persisted: {
    controls: input, showPoints: false, savePoints: true, answers: ["x", "y"],
    stats: stats(["Answer"], [["x"], ["y"]])
  },
  existing: { controls: input, previous: "5 / 5 pontos. Seu melhor tempo é 2:00." },
  mismatched: {
    controls: '<button class="finish-mc">Finish</button>', options: ["a"],
    board: question(1, "1. Prompt", choice("a", "A"), choice("b", "B")),
    stats: stats(["Question", "Answer"], [["Prompt", "missing"]])
  },
  "no-stats": { controls: input },
  "user-only": { featured: false, controls: input },
  "badge-only": {
    featured: false, showPoints: false, controls: input, answers: ["a", "b"],
    stats: stats(["Answer"], [["a"], ["b"]])
  },
  "badge-replay": {
    previous: "5 / 5 points", controls: input, answers: ["a", "b"],
    stats: stats(["Answer"], [["a"], ["b"]])
  },
  slow: {
    controls: input, answers: ["a"], stats: stats(["Answer"], [["a"]]),
    onStart: 'get("quiz-controls-holder").hidden=true;'
  }
};

const localeRoutes = { en: "/page/", de: "/de/seite/", es: "/es/pagina/", fr: "/fr/page/",
  it: "/it/pagina/", nl: "/nl/pagina/", pl: "/pl/strona/", pt: "/pt/pagina/", fi: "/fi/sivu/" };

function catalogue(names, next = "", language = "en", previous = "") {
  const cards = names.map(name => '<div class="quiz"><div class="title">' + link(name) + '</div></div>').join("");
  return '<!doctype html><html lang="' + language + '"><h1>Featured</h1>' +
    '<main class="fp-main">' +
    '<div class="fp-day"><div class="fp-quizzes">' + cards +
    '<div class="quiz"><div class="title"><a href="/quizzes/random">Random</a></div></div></div></div>' +
    '<div class="page-links-top">' +
    (previous ? '<a href="' + previous + '">Prev</a>' : "") +
    (next ? '<a href="' + next + '">Seuraava</a>' : "") +
    '</div></main><aside id="hot-quizzes"><h2>New and Popular</h2>' +
    '<a href="/quizzes/how-many-countries-can-you-name">Countries of the World Quiz</a>' +
    '<a href="/user-quizzes/2/fast-typing-a-to-z">Fast Typing A to Z</a>' +
    '<a href="/page/3">Sidebar link</a>' + link("sidebar-should-not-open") + '</aside>';
}

function archive(names, next = "", language = "en") {
  return '<!doctype html><html lang="' + language + '"><h1>All Featured Quizzes</h1>' +
    '<aside id="hot-quizzes"><h2>New and Popular</h2><div class="scroller"><table><tr><td>' +
    link("sidebar-should-not-open") + '</td></tr></table></div>' +
    '<div class="link-table"><a href="/tags/all/3">Sidebar page</a></div></aside>' +
    '<div class="scroller"><table><thead><tr><th>Takes</th><th>Quiz</th></tr></thead><tbody>' +
    names.map(name => '<tr><td>42</td><td>' + link(name) + '</td></tr>').join("") +
    '<tr hidden><td></td><td>' + link("filtered-quiz") + '</td></tr></tbody></table></div>' +
    '<div class="link-table">' + (next ? '<a href="' + next + '">Next &gt;</a>' : "") + "</div>";
}

function badgeList() {
  const badgeLink = name => '<a href="' + fixturePath(name) + '?badge=fixture">' + name + '</a>';
  return '<h1>Fixture Badge</h1><div class="scroller"><table>' +
    '<tr><th>Quiz</th><th>Required</th><th>Your Best</th><th>Achieved?</th></tr>' +
    '<tr><td>' + badgeLink("badge-done") + '</td><td>1 / 2</td><td>1</td><td data-key="1">✓</td></tr>' +
    '<tr><td>' + badgeLink("badge-replay") + '</td><td>2 / 2</td><td>1</td><td data-key="0"></td></tr>' +
    '<tr><td>' + badgeLink("badge-only") + '</td><td>2 / 2</td><td>0</td><td data-key="0"></td></tr>' +
    '<tr><td>' + link("badge-unrelated") + '</td><td>2 / 2</td><td>0</td><td data-key="0"></td></tr>' +
    '</table></div><aside id="hot-quizzes"><h2>New and Popular</h2>' + badgeLink("sidebar-should-not-open") + "</aside>";
}

test("v39 follows the dated feed, an open Featured catalogue or the selected badge", { timeout: 90000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), "jetpunk-test-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium",
      args: ["--disable-extensions-except=" + directory, "--load-extension=" + directory]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
    const existingTabs = await worker.evaluate(() => chrome.tabs.query({}));
    assert.equal(existingTabs.length, 1);
    await worker.evaluate(() => {
      const update = chrome.tabs.update.bind(chrome.tabs);
      globalThis.dragErrors = 0;
      chrome.tabs.update = (id, properties) => {
        if (properties.url.endsWith("/quizzes/numeric") && globalThis.dragErrors < 2) {
          globalThis.dragErrors++;
          return Promise.reject(new Error("Tabs cannot be edited right now (user may be dragging a tab)."));
        }
        return update(id, properties);
      };
    });
    const quiz = context.pages()[0];
    const popup = await context.newPage();
    await popup.goto(new URL("/popup.html", worker.url()).href);
    const requests = [];
    const queryRequests = [];
    await context.route(origin + "/**", route => {
      const { pathname, search } = new URL(route.request().url());
      if (!route.request().isNavigationRequest()) return route.fulfill({ status: 404, body: "" });
      requests.push(pathname);
      if (search) queryRequests.push(pathname + search);
      let body = '<h1>Fixture not configured</h1>';
      const match = pathname.match(/^\/(?:quizzes|user-quizzes\/\d+)\/([^/]+)(\/stats)?$/);
      if (pathname === "/") body = catalogue(["numeric", "months", "ordered", "oldwest", "picture", "ordered-picture",
        "click", "click-picture", "choice", "tiles", "sudden", "sudden-repeated", "memory", "point"], "/page/2/");
      else if (pathname === "/page/2") body = catalogue(["image-point", "map", "letter-map", "reverse-map", "guest", "persisted", "existing",
        "mismatched", "no-stats", "user-only", "numeric"], "", "en", "/");
      else if (pathname === "/pt") body = catalogue(["slow", "mismatched"], "", "pt");
      else if (pathname === "/pt/destacados/2") body = archive(["slow"], "", "pt");
      else if (pathname.replace(/\/$/, "") === "/tags/all") body = archive(["months", "numeric"], "/tags/all/2?sort=fixture");
      else if (pathname === "/tags/all/2") body = archive(["existing"]);
      else if (pathname === "/badges/fixture") body = badgeList();
      else if (match && cases[match[1]]) {
        const data = cases[match[1]];
        body = match[2] ? (data.stats ? statsTable(data.stats) + (data.statsBoard || "") : "<h1>Sem estatísticas</h1>") : game(match[1], data);
      }
      return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body });
    });

    const read = () => worker.evaluate(() => chrome.storage.local.get(["featuredResults", "logs"]));
    const until = async (check, timeout = 45000) => {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        if (await check()) return;
        await new Promise(resolve => setTimeout(resolve, 90));
      }
      assert.fail("Timed out. " + JSON.stringify(await read()));
    };
    const press = async id => popup.evaluate(id => document.getElementById(id).click(), id);
    const completedRuns = async () => (await read()).logs?.filter(log => log.includes("Очередь квизов завершена")).length;
    await quiz.goto(origin + "/");
    await quiz.bringToFront();
    await press("start");
    await until(async () => await completedRuns() === 1);
    const { featuredResults: results } = await read();
    for (const name of ["numeric", "months", "ordered", "oldwest", "picture", "ordered-picture", "click", "click-picture",
      "choice", "tiles", "sudden", "sudden-repeated", "memory", "point", "image-point", "map", "letter-map", "reverse-map",
      "persisted", "existing"]) {
      assert.equal(results[fixturePath(name)], "done", name + " · " + JSON.stringify(await read()));
    }
    for (const name of ["mismatched", "no-stats", "user-only"]) assert.equal(results[fixturePath(name)], "skipped", name);
    assert.equal(results[fixturePath("guest")], "unconfirmed");
    assert.equal(requests.filter(url => url === "/quizzes/persisted").length, 3);
    assert.ok(requests.includes("/user-quizzes/216055/oldwest/stats"));
    assert.equal(await worker.evaluate(() => globalThis.dragErrors), 2);
    assert.deepEqual(requests.slice(0, 3), ["/", "/quizzes/numeric", "/quizzes/numeric/stats"]);
    assert.ok(requests.indexOf("/quizzes/numeric") < requests.indexOf("/quizzes/months"));
    assert.ok(requests.indexOf("/quizzes/point") < requests.indexOf("/page/2"));
    assert.ok(requests.indexOf("/page/2") < requests.indexOf("/quizzes/image-point"));
    assert.ok(!requests.some(url => /sidebar|random|how-many-countries-can-you-name|fast-typing-a-to-z|existing\/stats|user-only\/stats|^\/page\/3$/.test(url)));
    assert.equal(requests.filter(url => url === "/quizzes/numeric/stats").length, 1);
    assert.equal(context.pages().length, 2);
    assert.equal((await worker.evaluate(() => chrome.tabs.query({}))).some(tab => tab.id === existingTabs[0].id), true);
    await quiz.waitForURL(origin + "/page/2");
    await press("stats");
    await popup.waitForFunction(() => document.getElementById("status").textContent.includes("Подтверждено 5/5: 20"));
    assert.equal(await quiz.evaluate(() => sessionStorage.getItem("mismatched")), null);
    assert.equal(await quiz.evaluate(() => sessionStorage.getItem("wrong-input")), null);

    const beforeArchive = requests.length;
    await quiz.goto(origin + "/tags/all/");
    await quiz.bringToFront();
    await press("start");
    await until(async () => await completedRuns() === 2);
    await quiz.waitForURL(origin + "/tags/all/2?sort=fixture");
    const archiveRequests = requests.slice(beforeArchive);
    assert.deepEqual(archiveRequests.slice(0, 3), ["/tags/all/", "/quizzes/months", "/quizzes/months/stats"]);
    assert.ok(archiveRequests.indexOf("/quizzes/numeric") < archiveRequests.indexOf("/tags/all/2"));
    assert.ok(archiveRequests.indexOf("/tags/all/2") < archiveRequests.indexOf("/quizzes/existing"));
    assert.ok(queryRequests.includes("/tags/all/2?sort=fixture"));
    assert.ok(!archiveRequests.some(url => url === "/" || /sidebar|filtered-quiz|\/tags\/all\/3/.test(url)));

    const beforeBadge = requests.length;
    await quiz.goto(origin + "/badges/fixture");
    await quiz.bringToFront();
    await press("start");
    await until(async () => await completedRuns() === 3);
    await quiz.waitForURL(origin + "/badges/fixture");
    const badgeRequests = requests.slice(beforeBadge);
    assert.ok(badgeRequests.includes("/quizzes/badge-replay/stats"));
    assert.ok(badgeRequests.includes("/quizzes/badge-only/stats"));
    assert.ok(!badgeRequests.some(url => url === "/" || /sidebar|badge-done|badge-unrelated/.test(url)));
    assert.ok(queryRequests.includes("/quizzes/badge-replay?badge=fixture"));
    assert.ok(!queryRequests.some(url => url.includes("/stats?badge=")));
    const afterBadge = await read();
    assert.ok(afterBadge.logs.some(log => log.includes("/quizzes/badge-only?badge=fixture") && log.includes("badge_pass")));
    assert.equal(afterBadge.featuredResults[fixturePath("badge-only")], undefined);
    assert.equal(afterBadge.featuredResults[fixturePath("numeric")], "done");

    await quiz.goto(origin + "/pt/destacados/2");
    await quiz.bringToFront();
    await press("start");
    await quiz.waitForURL(origin + "/quizzes/slow");
    await until(async () => await quiz.evaluate(() => sessionStorage.getItem("slow") === "started").catch(() => false));
    await press("stop");
    await quiz.waitForURL(origin + "/pt/destacados/2");
    assert.equal((await read()).featuredResults[fixturePath("slow")], undefined);

    await context.route(origin + "/de/featured", route =>
      route.fulfill({ status: 403, contentType: "text/html", body: "<title>Just a moment...</title>" }));
    await quiz.goto(origin + "/de/featured");
    await quiz.bringToFront();
    await press("start");
    await until(async () => (await read()).logs?.some(log => log.includes("страницу проверки браузера")));
    assert.equal(quiz.url(), origin + "/de/featured");

    for (const [language, routePrefix] of Object.entries(localeRoutes)) {
      const current = origin + routePrefix + "2";
      const next = routePrefix + "3";
      const home = language === "en" ? "/" : "/" + language;
      await context.route(current, route =>
        route.fulfill({ contentType: "text/html", body: catalogue(["numeric"], next, language, home) }));
      await quiz.goto(current);
      const [fixture] = await worker.evaluate(async () => (await chrome.tabs.query({}))
        .filter(tab => tab.active));
      const found = await worker.evaluate(async id => {
        await chrome.scripting.executeScript({ target: { tabId: id }, files: ["page.js"] });
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: id }, func: () => ({
            home: globalThis.jetPunkAuto.homePath(),
            ...globalThis.jetPunkAuto.catalogue()
          })
        });
        return frame.result;
      }, fixture.id);
      assert.deepEqual(found, { home, kind: "front", links: ["/quizzes/numeric"], next, ready: true }, language);
    }
  } finally {
    await context?.close();
    assert.equal(path.dirname(profile), path.resolve(tmpdir()));
    await rm(profile, { recursive: true, force: true });
  }
});
