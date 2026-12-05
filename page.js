(() => {
  if (globalThis.jetPunkAuto) return;

  const $ = (selector, root = document) => root?.querySelector(selector) ?? null;
  const all = (selector, root = document) => Array.from(root?.querySelectorAll(selector) ?? []);
  const normalize = value => (value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  const key = value => normalize(value).toLowerCase().replace(/[’‘]/g, "'").replace(/[–—]/g, "-");
  const fold = value => key(value).normalize("NFD").replace(/\p{M}/gu, "");
  const text = el => {
    if (!el) return "";
    if (el instanceof HTMLElement && el.getClientRects().length) return normalize(el.innerText);
    if (!el.querySelector("br, div, p")) return normalize(el.textContent);
    const copy = el.cloneNode(true);
    for (const child of all("br, div, p", copy)) child.before(" ");
    return normalize(copy.textContent);
  };
  const imageKey = element => {
    if (!element) return "";
    const images = element.matches("img") ? [element] : all("img", element);
    return images.map(img => {
      const src = img.getAttribute("data-src") || img.getAttribute("src");
      if (!src) return "";
      try {
        const file = new URL(src, location.href).pathname.replace(/\/+/g, "/");
        return file.startsWith("/img/user-img/")
          ? file.replace(/-(?:\d+x\d+|\d+|pl|sm|md|lg)(?=\.[^.]+$)/i, "")
          : file;
      } catch {
        return "";
      }
    }).filter(Boolean).join("|");
  };
  const label = (el, question = false) => {
    const image = imageKey(el);
    const value = text(el);
    return image ? "img:" + image : key(question ? value.replace(/^\d+[.)]\s+/, "") : value);
  };
  const number = el => {
    const value = text(el).replace(/[\s,.'’]/g, "").replace("−", "-");
    return /^-?\d+$/.test(value) ? Number(value) : null;
  };
  const visible = el => el && el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const quiz = () => $(".quiz-container");
  const grid = () => $("#grid", quiz());
  const input = () => $("#txt-answer-box, #answer-box-holder input", quiz());
  const score = () => number($("#num-guessed", quiz()));
  const remaining = () => number($("#num-remaining", quiz()));
  const ended = () => visible($("#post-game-boxes", quiz()));
  const started = () => visible($("#quiz-controls-holder", quiz())) && !ended();

  const frontPageSegments = {
    en: "page", de: "seite", es: "pagina", fr: "page", it: "pagina",
    nl: "pagina", pl: "strona", pt: "pagina", fi: "sivu"
  };
  const featuredCatalogues = ["/tags/all", "/de/featured", "/es/recomendado", "/fr/propose",
    "/it/featured", "/nl/aanbevolen", "/pl/wszystkie", "/pt/destacados", "/fi/suositellut"];
  const quizPath = /^\/(?:quizzes\/(?!random(?:\/|$))[^/]+|user-quizzes\/\d+\/[^/]+)\/?$/;

  function frontPageLanguage() {
    const pathLanguage = location.pathname.split("/")[1];
    const pageLanguage = document.documentElement.lang.split("-")[0].toLowerCase();
    if (Object.hasOwn(frontPageSegments, pathLanguage)) return pathLanguage;
    return Object.hasOwn(frontPageSegments, pageLanguage) ? pageLanguage : "en";
  }

  function homePath() {
    const language = frontPageLanguage();
    return language === "en" ? "/" : "/" + language;
  }

  function catalogue() {
    const pathname = location.pathname.replace(/\/$/, "") || "/";
    const listRoot = pathname.replace(/\/\d+$/, "");
    const badge = pathname.match(/^\/badges\/([^/]+)$/)?.[1];
    const archive = featuredCatalogues.includes(listRoot) || /^\/tags\/[^/]+$/.test(listRoot);
    const main = $(".fp-main");
    if (!main && !archive && !badge) return null;

    const kind = badge ? "badge" : archive ? "archive" : "front";
    const table = kind !== "front" ? all(".scroller table")
      .find(candidate => !candidate.closest("#hot-quizzes, .hot-quizzes, .fp-panel")) : null;
    const anchors = kind === "front" ? all(".fp-day .fp-quizzes .quiz .title a[href]", main)
      : all("tbody td a[href]", table);
    const links = new Set();
    const badgeRequirements = {};
    for (const link of anchors) {
      const href = new URL(link.href);
      if (href.origin !== location.origin || !quizPath.test(href.pathname)) continue;
      const path = href.pathname.replace(/\/$/, "");
      if (badge) {
        if (href.searchParams.get("badge") !== badge) continue;
        const cells = link.closest("tr").cells;
        const required = Number(text(cells[1]).split("/")[0].replace(/[\s,.'’]/g, ""));
        if (!(required > 0) || cells[3]?.dataset.key === "1" || number(cells[2]) >= required) continue;
        const badgePath = path + "?badge=" + encodeURIComponent(badge);
        badgeRequirements[badgePath] = required;
        links.add(badgePath);
      } else if (visible(link)) links.add(path);
    }
    if (badge) return { kind, links: [...links], next: null, badgeRequirements, ready: Boolean(table) };

    const home = homePath().replace(/\/$/, "");
    const pagination = archive ? listRoot + "/" : home + "/" + frontPageSegments[frontPageLanguage()] + "/";
    const currentNumber = pathname.startsWith(pagination) ? Number(pathname.slice(pagination.length)) : 1;
    const nextPath = pagination + (currentNumber + 1);
    const next = all(".page-links-top a[href], .link-table a[href]", archive ? document : main).find(link =>
      !link.closest("#hot-quizzes, .hot-quizzes, .fp-panel") &&
      link.origin === location.origin && link.pathname.replace(/\/$/, "") === nextPath);
    return { kind, links: [...links], next: next ? nextPath + next.search : null,
      ready: archive ? Boolean(table) : Boolean($(".fp-day", main)) };
  }

  function format() {
    const board = grid();
    if ($("#clicks-left", quiz())) return "point-clicker";
    if ($(".ts-question", board)) return "tile-select";
    if ($(".choice-button[data-choice]", board)) return "multiple-choice";
    if (input()) return $("#photo-grid, #photo-holder, .photo-holder", board) ? "picture" : "text";
    if ($(".click-pane .hint-holder", board) && $(".answer-bubble[data-id]", board)) return "click";
    if ($("#map-header-text", board) && $("svg", board)) return "map-target";
    if ($(".map-answer", board)) return "map-choice";
    if ($(".grid-item[data-id]", board) && $("#num-remaining", quiz())) return "sudden-death";
    return "unknown";
  }

  function points() {
    const best = text($("#best-score-msg", quiz()));
    if (/^5\s*[/／]\s*5(?!\d)/.test(best)) return 5;
    const box = $("#points-box", quiz());
    if (!visible(box)) return null;
    const match = text(box).match(/(?:^|\s)([0-5])\s*(?:[/／]|\s(?:of|de|von|sur|di|van|z)\s)\s*5(?!\d)/i);
    return match ? Number(match[1]) : null;
  }

  function inspect() {
    const type = format();
    const headers = new Set();
    if (type === "text") {
      for (const block of all("table.block", grid())) {
        const rows = Array.from(block.rows);
        const heading = rows.find(row => Array.from(row.cells).some(cell => cell.matches(".gx1")));
        if (!heading) continue;
        for (const display of all("td.answer-display", block)) {
          const title = key(text(heading.cells[display.cellIndex]));
          if (title) headers.add(title);
        }
      }
    }
    return {
      title: text($("h1", quiz())),
      featured: Boolean($(".featured-holder", quiz())),
      format: type,
      answerHeaders: [...headers],
      alreadyFive: points() === 5,
      ready: visible($("#start-button", quiz())),
      statsPath: $("a[href$='/stats']", quiz())?.pathname || location.pathname.replace(/\/$/, "") + "/stats"
    };
  }

  const answerHeader = /^(?:answers?|antwort(?:en)?|réponses?|respuestas?|odpowied(?:ź|zi)|respostas?|antwoord(?:en)?|rispost[ae]|vastaus|vastaukset)$/i;
  const pointHeader = /^(?:points?|punkte|puntos?|pontos?|punten|punti|punkty|piste(?:et|itä)?)$/i;
  const yes = new Set(["yes", "ja", "oui", "si", "sim", "tak", "kylla"]);
  const no = new Set(["no", "nein", "non", "nao", "nee", "nie", "ei"]);

  function readStats(type, quizHeaders = []) {
    const table = all("table").find(table =>
      table.rows[0]?.cells[0]?.matches("th[data-col]") &&
      table.rows[1]?.querySelector(".stat-correct .pct"));
    if (!table) return null;
    const header = Array.from(table.rows[0].cells, text);
    const first = Array.from(table.rows[1].cells);
    const stat = first.findIndex(cell => $(".stat-correct .pct", cell));
    if (stat < 1) return null;
    const fields = header.slice(0, stat);
    const explicit = fields.findIndex(value => answerHeader.test(value));
    const fromGrid = fields.map((value, index) => quizHeaders.includes(key(value)) ? index : -1)
      .filter(index => index >= 0);
    const named = fields.findIndex(value => /^(?:teams?|justice|cit(?:y|ies))$/i.test(value));
    const lastNamed = fields.findLastIndex(Boolean);
    const answer = explicit >= 0 ? [explicit] : fromGrid.length ? fromGrid : [named >= 0 ? named : Math.max(0, lastNamed)];
    const weight = fields.findIndex(value => pointHeader.test(value));
    if (type === "point-clicker" && weight < 0) return null;
    const rows = Array.from(table.rows).slice(1)
      .filter(row => row.cells.length > stat && $(".stat-correct .pct", row.cells[stat]))
      .map(row => {
        const cells = Array.from(row.cells).slice(0, stat);
        return {
          answers: answer.map(index => text(cells[index])).filter(Boolean),
          value: label(cells[answer[0]]),
          hints: cells.filter((_, i) => !answer.includes(i)).map(cell => label(cell)).filter(Boolean),
          question: label(cells[0]),
          option: label(cells[1]),
          select: yes.has(fold(text(cells[2]))) ? true : no.has(fold(text(cells[2]))) ? false : null,
          points: weight >= 0 ? number(cells[weight]) : null
        };
      });
    if (!rows.length) return null;
    const correctGrid = type === "sudden-death" ? all("#grid .grid-item.quiz-stats-answer[data-id]")
      .filter(tile => tile.style.backgroundColor && !tile.style.opacity).map(tile => tile.dataset.id) : [];
    return { rows, correctGrid };
  }

  function selectionPlan(type, data) {
    if (type === "multiple-choice") {
      const questions = all(".question[data-answer]", grid());
      const choices = questions.map(question => {
        const prompt = label($(".question-text", question), true);
        const answers = new Set(data.rows.filter(row => row.question === prompt).map(row => row.option));
        return all(".choice-button[data-choice]", question).filter(choice =>
          answers.has(label($(".choice-text", choice) || choice)));
      });
      if (!choices.length || choices.some(matches => matches.length !== 1)) return null;
      return choices.map(matches => matches[0]);
    }
    if (type === "tile-select") {
      const questions = all(".ts-question", grid());
      const plan = questions.map(question => {
        const prompt = label($(".question-text", question));
        const tiles = all(".ts-tile[data-tile]", question).map(tile => {
          const matches = new Set(data.rows.filter(row =>
            row.question === prompt && row.option === label(tile)).map(row => row.select));
          if (matches.size !== 1 || matches.has(null)) return null;
          return { tile, select: matches.has(true) };
        });
        return tiles.length && tiles.every(Boolean) ? { question, tiles } : null;
      });
      return plan.length && plan.every(Boolean) ? plan : null;
    }
    const options = all(".grid-item[data-id]", grid());
    const index = new Map();
    for (const option of options) {
      const preview = all("img.pic1", option).find(visible);
      const value = label(preview || option);
      if (!value) continue;
      if (!index.has(value)) index.set(value, []);
      index.get(value).push(option);
    }
    if (type === "point-clicker") {
      const limit = number($("#clicks-left", quiz()));
      const ordered = [...data.rows].sort((a, b) => b.points - a.points);
      if (!limit || ordered.length < limit || ordered.some(row => row.points === null)) return null;
      const best = ordered.slice(0, limit);
      const plan = best.map(row => index.get(row.value));
      if (plan.some(options => options?.length !== 1)) return null;
      const choices = plan.map(options => options[0]);
      return new Set(choices).size === limit ? choices : null;
    }
    const counts = new Map();
    for (const row of data.rows) counts.set(row.value, (counts.get(row.value) || 0) + 1);
    const target = remaining();
    if (!target) return null;
    if (data.correctGrid?.length) {
      const published = new Set(data.correctGrid);
      const matches = options.filter(option => published.has(option.dataset.id));
      if (matches.length === target) return matches;
    }
    const choices = [];
    for (const [value, options] of index) {
      const count = counts.get(value) || 0;
      if (count && count < options.length) return null;
      if (count) choices.push(...options);
    }
    return choices.length === target ? choices : null;
  }

  const usStates = ("AL:Alabama|AK:Alaska|AZ:Arizona|AR:Arkansas|CA:California|CO:Colorado|CT:Connecticut|" +
    "DE:Delaware|DC:District of Columbia|FL:Florida|GA:Georgia|HI:Hawaii|ID:Idaho|IL:Illinois|IN:Indiana|" +
    "IA:Iowa|KS:Kansas|KY:Kentucky|LA:Louisiana|ME:Maine|MD:Maryland|MA:Massachusetts|MI:Michigan|" +
    "MN:Minnesota|MS:Mississippi|MO:Missouri|MT:Montana|NE:Nebraska|NV:Nevada|NH:New Hampshire|" +
    "NJ:New Jersey|NM:New Mexico|NY:New York|NC:North Carolina|ND:North Dakota|OH:Ohio|OK:Oklahoma|" +
    "OR:Oregon|PA:Pennsylvania|RI:Rhode Island|SC:South Carolina|SD:South Dakota|TN:Tennessee|TX:Texas|" +
    "UT:Utah|VT:Vermont|VA:Virginia|WA:Washington|WV:West Virginia|WI:Wisconsin|WY:Wyoming")
    .split("|").map(pair => pair.split(":"));
  const brStates = ("AC:Acre|AL:Alagoas|AP:Amapá|AM:Amazonas|BA:Bahia|CE:Ceará|DF:Distrito Federal|" +
    "ES:Espírito Santo|GO:Goiás|MA:Maranhão|MT:Mato Grosso|MS:Mato Grosso do Sul|MG:Minas Gerais|" +
    "PA:Pará|PB:Paraíba|PR:Paraná|PE:Pernambuco|PI:Piauí|RJ:Rio de Janeiro|RN:Rio Grande do Norte|" +
    "RS:Rio Grande do Sul|RO:Rondônia|RR:Roraima|SC:Santa Catarina|SP:São Paulo|SE:Sergipe|TO:Tocantins")
    .split("|").map(pair => pair.split(":"));
  const countryAliases = {
    GB: ["UK", "Great Britain", "United Kingdom"], CZ: ["Czech Republic", "Czechia"],
    MK: ["Macedonia", "North Macedonia"], XK: ["Kosovo"], VA: ["Vatican City", "Vaticano"],
    TR: ["Turkey", "Türkiye"], CI: ["Ivory Coast"], CD: ["Democratic Republic of the Congo", "DR Congo"],
    CG: ["Republic of the Congo", "Congo"], SZ: ["Swaziland"], TL: ["East Timor"],
    US: ["USA", "United States of America"], MM: ["Burma"], KP: ["North Korea"], KR: ["South Korea"],
    FK: ["Falkland Islands"]
  };
  const mapKey = value => fold(value).replace(/\s+\((?:uk|us|usa|fr|nl|dk|no|au|nz)\)$/, "").replace(/[^a-z0-9]/g, "");

  function mapLabels(data) {
    const options = all(".map-answer", grid()).map(labelValue => label(labelValue));
    const known = new Set([...options, ...data.rows.map(row => row.value)].map(fold));
    const regions = [usStates, brStates].map(entries => ({
      entries: new Map(entries),
      matches: entries.filter(([, name]) => known.has(fold(name))).length
    })).sort((a, b) => b.matches - a.matches);
    const subdivisions = regions[0].matches >= 4 ? regions[0].entries : null;
    const language = document.documentElement.lang || "en";
    const localNames = new Intl.DisplayNames([language], { type: "region", fallback: "none" });
    const englishNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
    return element => {
      const id = element.id || element.closest("[id]")?.id || "";
      const code = id.match(/^(?:US-|BR-)?([a-z]{2})(?=$|[-_.\d])/i)?.[1].toUpperCase();
      const names = [element.getAttribute("aria-label"), element.getAttribute("data-name"),
        element.getAttribute("data-label"), text($("title", element)),
        element.tagName.toLowerCase() === "text" ? text(element) : "", id,
        id.replace(/^(?:city|dot|marker|place)[-_.]/i, "")];
      if (code && !subdivisions) names.push(localNames.of(code), englishNames.of(code), ...(countryAliases[code] || []));
      if (subdivisions?.has(code)) names.push(subdivisions.get(code));
      return [...new Set(names.filter(Boolean).map(mapKey))];
    };
  }

  function tap(element) {
    if (!visible(element) || element.disabled || element.getAttribute("aria-disabled") === "true") return false;
    if (element instanceof HTMLElement) element.click();
    else element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
    return true;
  }

  async function solveMap(type, data, job) {
    const names = mapLabels(data);
    const targetMode = type === "map-target";
    const board = grid();
    const mapElements = all("svg .map-clickable[id], svg [id][aria-label], svg path[id], svg circle[id], svg polygon[id]", board);
    const shapes = mapElements.map(shape => ({ shape, names: names(shape) }));
    const instructions = fold(text($(".instructions", quiz())));
    const letterQuiz = !targetMode &&
      /\b(?:(?:begin|start) with a certain letter|paises que comecam com ela)\b/.test(instructions);
    const reported = new Set(data.rows.map(row => mapKey(row.value)));
    const attempts = score() + (remaining() ?? 0);
    for (let i = 0; i < attempts && !job.cancelled && !ended(); i++) {
      const before = score();
      let button;
      if (targetMode) {
        const prompt = mapKey(text($("#map-header-text", board)));
        if (!reported.has(prompt)) return "map_prompt_not_in_stats";
        const matches = shapes.filter(({ shape, names }) => visible(shape) && names.includes(prompt));
        const canonical = matches.find(({ shape }) => shape.classList.contains("map-clickable"));
        button = (canonical || matches[0])?.shape;
      } else {
        const highlighted = all(".map-highlight", board).filter(visible);
        const possible = new Set(highlighted.flatMap(names));
        const options = all(".map-answer.map-active-answer", board).filter(visible);
        const matched = options.filter(option => possible.has(mapKey(label(option))));
        if (matched.length === 1) button = matched[0];
        if (!button && letterQuiz && highlighted.length) {
          const initial = options.filter(option => {
            const letter = fold(label(option));
            return /^[a-z]$/.test(letter) && highlighted.every(shape =>
              names(shape).some(name => name.length > 2 && name.startsWith(letter)));
          });
          if (initial.length === 1) button = initial[0];
        }
      }
      if (!button || !tap(button)) return "map_match_missing";
      await until(() => ended() || score() > before, job, 850);
      if (!ended() && score() === before) return "map_answer_rejected";
    }
    return ended() ? null : "map_incomplete";
  }

  async function solveClick(data, job) {
    const board = grid();
    const activeHint = () => {
      const shown = all(".click-pane .hint-holder", board).filter(visible);
      return shown.length === 1 ? shown[0] : null;
    };
    const attempts = remaining() ?? all(".click-pane .hint-holder", board).length;
    for (let i = 0; i < attempts && !job.cancelled && !ended(); i++) {
      await until(activeHint, job, 1200);
      if (job.cancelled || ended()) break;
      const hint = activeHint();
      const prompt = label($(".hint", hint));
      const answers = new Set(data.rows.filter(row => row.question === prompt).map(row => row.value));
      const choices = all(".answer-bubble.active[data-id]", board)
        .filter(choice => visible(choice) && answers.has(label(choice)));
      if (choices.length !== 1) return "click_hint_or_answer_not_found";
      const before = score();
      if (!tap(choices[0])) return "choice_click_failed";
      if (!await until(() => ended() || (score() > before && (i === attempts - 1 ||
        (activeHint() && activeHint() !== hint))), job, 2200)) return "click_answer_rejected";
    }
    return null;
  }

  async function until(ready, job, timeout) {
    const deadline = Date.now() + timeout;
    while (!job.cancelled && !ready() && Date.now() < deadline) await wait(35);
    return !job.cancelled && ready();
  }

  function answerVariants(answer) {
    const marked = [...answer.matchAll(/\{([^{}]+)\}/g)].map(match => match[1]).join(" ");
    if (normalize(marked)) return [normalize(marked)];
    const choices = answer.split("|").map(normalize);
    return [...new Set([...choices, answer].filter(Boolean))];
  }

  function activeClues() {
    const clues = new Set();
    const active = all(".answer-display.highlighted, #photo-grid .highlighted, .photo-holder.selected, .photo-holder.highlighted", grid());
    for (const cell of active) {
      const row = cell.closest("tr");
      if (row) {
        for (const hint of Array.from(row.cells).filter(el => !el.matches(".answer-display"))) clues.add(label(hint));
      }
      const photo = cell.dataset.answer && grid()?.getElementsByClassName("scroll-target-" + cell.dataset.answer)[0];
      const holder = photo || cell.closest(".photo-holder") || cell.parentElement;
      const image = imageKey(holder);
      if (image) clues.add("img:" + image);
    }
    const shown = all("#photo-grid .photo-holder img, #grid .photo-holder img", quiz()).filter(visible);
    if (shown.length === 1) clues.add(label(shown[0]));
    clues.delete("");
    return clues;
  }

  async function solveText(data, job) {
    const field = input();
    if (!await until(() => visible(field), job, 2000)) return "answer_input_missing";
    const rows = data.rows.map(row => ({ ...row, variants: row.answers.flatMap(answerVariants) }));
    const candidates = [...new Set(rows.flatMap(row => row.variants))];
    if (!candidates.length) return "text_answers_missing";
    const attempted = new Set();
    const deadline = Date.now() + 180_000;
    let tries = 0;
    const send = (value, type) => {
      field.value = value;
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: type, data: value || null }));
    };
    field.focus({ preventScroll: true });

    while (!job.cancelled && !ended() && Date.now() < deadline && tries < 10000) {
      const before = score();
      const clues = activeClues();
      const matched = clues.size ? rows.filter(row => row.hints.some(hint => clues.has(hint))) : [];
      const priority = matched.flatMap(row => row.variants);
      const ordered = all(".answer-display.highlighted, .photo-holder.highlighted", grid()).length > 0;
      const variants = ordered ? [...new Set([...priority, ...candidates])] : candidates;
      let accepted = false;

      for (const value of variants) {
        if (job.cancelled || ended() || Date.now() >= deadline || tries >= 10000) break;
        if (!ordered && attempted.has(value)) continue;
        attempted.add(value);
        tries++;
        if (field.value) send("", "deleteContentBackward");
        send(value, "insertText");
        await wait(12);
        if (ended() || score() > before) {
          accepted = true;
          if (ordered) break;
        }
      }

      if (!accepted || !ordered) break;
    }
    if (ended() || job.cancelled) return null;
    return "unmatched_text_answers";
  }

  async function solveSelection(type, plan, job) {
    if (type === "tile-select") {
      const pages = new Map(plan.map(item => [item.question, item.tiles]));
      const activeQuestion = () => {
        const shown = all(".ts-question", grid()).filter(visible);
        return shown.length === 1 ? shown[0] : null;
      };
      while (!job.cancelled && pages.size) {
        const current = activeQuestion();
        const tiles = pages.get(current);
        if (!tiles) return "tile_question_not_found";
        for (const { tile, select } of tiles) {
          if (job.cancelled) return null;
          if (select !== tile.classList.contains("tile-selected") && !tap(tile)) return "tile_click_failed";
        }
        pages.delete(current);
        if (!pages.size) break;
        if (!tap($(".btn-next", current))) return "tile_next_missing";
        if (!await until(() => pages.has(activeQuestion()), job, 2000)) {
          return "tile_next_timeout";
        }
      }
    } else {
      for (const button of plan) {
        if (job.cancelled || ended()) break;
        if (!tap(button)) return "choice_click_failed";
        await wait(25);
      }
    }
    if (job.cancelled || ended()) return null;
    const finish = type === "multiple-choice" ? ".finish-mc" : ".finish-tile";
    if (type === "multiple-choice" || type === "tile-select") {
      if (!tap(all(finish, quiz()).find(visible))) return "finish_button_missing";
    }
    return await until(ended, job, 2200) ? null : "quiz_did_not_finish";
  }

  async function resultFor(job, reason, required) {
    if (!ended()) await until(ended, job, 4000);
    if (job.cancelled) return { status: "stopped" };
    if (!ended()) return { status: "failed", reason, answerScore: score() };
    await until(() => points() === 5, job, 2800);
    if (job.cancelled) return { status: "stopped" };
    const box = $("#stat-box", quiz());
    const guessed = number($(".user-score", box));
    const total = number($(".num-answers", box));
    const sitePoints = points();
    const answerScore = guessed === null || total === null ? null : guessed + "/" + total;
    if (required !== null) {
      if (guessed === null || guessed < required) return { status: "failed", reason: "badge_score_not_met", sitePoints, answerScore };
      if (sitePoints !== 5) return { status: "badge_pass", sitePoints, answerScore };
    }
    if (sitePoints === 5) return { status: "done", sitePoints, answerScore };
    if (total > 0 && guessed === total && sitePoints === null) {
      return { status: "unconfirmed", reason: "points_not_displayed", answerScore };
    }
    return { status: "failed", reason: reason || "less_than_five_points", sitePoints, answerScore };
  }

  let job = null;

  async function play(type, data, current, required) {
    const page = inspect();
    if (required === null && page.alreadyFive) return { status: "done", reason: "already_five", sitePoints: 5 };
    if (!page.ready || (required === null && !page.featured) || page.format !== type) {
      return { status: "skipped", reason: "quiz_changed" };
    }
    const isText = type === "text" || type === "picture";
    const isMap = type === "map-choice" || type === "map-target";
    const hasPlan = !isText && !isMap && type !== "click";
    const plan = hasPlan ? selectionPlan(type, data) : null;
    if (hasPlan && !plan) return { status: "skipped", reason: "public_answers_do_not_match" };
    if (current.cancelled) return { status: "stopped" };
    if (!tap($("#start-button", quiz()))) return { status: "skipped", reason: "start_button_missing" };
    if (!await until(started, current, 11000)) {
      return current.cancelled ? { status: "stopped" } : { status: "failed", reason: "start_timeout" };
    }
    let reason;
    if (isText) reason = await solveText(data, current);
    else if (isMap) reason = await solveMap(type, data, current);
    else if (type === "click") reason = await solveClick(data, current);
    else reason = await solveSelection(type, plan, current);
    return resultFor(current, reason, required);
  }

  globalThis.jetPunkAuto = {
    homePath, catalogue, inspect, readStats,
    start(type, data, required = null) {
      if (job && !job.result) return false;
      const current = { cancelled: false, result: null };
      job = current;
      play(type, data, current, required).then(
        result => { current.result = result; },
        error => { current.result = { status: "failed", reason: error.message }; }
      );
      return true;
    },
    result() {
      return job?.result || null;
    },
    stop() {
      if (job) job.cancelled = true;
    }
  };
})();
