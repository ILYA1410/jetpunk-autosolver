const VERSION = chrome.runtime.getManifest().version;
const ORIGIN = "https://www.jetpunk.com";
const PAGE_TIMEOUT = 22000;
const LOG_LIMIT = 500;
const HISTORY_KEY = "featuredResults";
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

let runState = null;

function ownPath(url) {
  if (!url) return null;
  const parsed = new URL(url);
  return parsed.origin === ORIGIN ? (parsed.pathname.replace(/\/$/, "") || "/") + parsed.search : null;
}

function ensureRunning(run) {
  if (run.stopped) throw new Error("Остановлено");
}

async function log(message) {
  const { logs = [] } = await chrome.storage.local.get("logs");
  const time = new Date().toLocaleTimeString();
  await chrome.storage.local.set({ logs: [...logs.slice(1 - LOG_LIMIT), "[" + time + "] " + message] });
}

async function script(tabId, options) {
  const [frame] = await chrome.scripting.executeScript({ target: { tabId }, ...options });
  return frame?.result;
}

function action(tabId, method, args = []) {
  return script(tabId, {
    func: (method, args) => globalThis.jetPunkAuto[method](...args),
    args: [method, args]
  });
}

async function targetTab(run) {
  const tab = await chrome.tabs.get(run.tabId);
  if (ownPath(tab.pendingUrl || tab.url) !== run.currentPath) {
    run.detached = true;
    throw new Error("Исходная вкладка перешла на другую страницу");
  }
  return tab;
}

async function editTab(run, edit, restoring = false) {
  for (let attempt = 0; ; attempt++) {
    if (!restoring) ensureRunning(run);
    await targetTab(run);
    if (!restoring) ensureRunning(run);
    try {
      return await edit();
    } catch (error) {
      if (attempt === 2 || !/Tabs cannot be edited right now/i.test(error.message)) throw error;
      await wait(220 * (attempt + 1));
    }
  }
}

async function load(run, path) {
  ensureRunning(run);
  const { tabId } = run;
  const original = await targetTab(run);
  const current = ownPath(original.pendingUrl || original.url);
  if (ownPath(original.url) !== path || original.pendingUrl || original.status !== "complete") {
    await editTab(run, () => chrome.tabs.update(tabId, { url: ORIGIN + path }));
    run.currentPath = path;
    const deadline = Date.now() + PAGE_TIMEOUT;
    for (;;) {
      ensureRunning(run);
      const tab = await chrome.tabs.get(tabId);
      if (ownPath(tab.url) === path && !tab.pendingUrl && tab.status === "complete") break;
      const observed = ownPath(tab.pendingUrl || tab.url);
      if (observed !== path && observed !== current) {
        run.detached = true;
        throw new Error("Переадресация или переход на другую страницу");
      }
      if (Date.now() >= deadline) throw new Error("Таймаут загрузки " + path);
      await wait(150);
    }
  }
  run.currentPath = path;
  ensureRunning(run);
  const challenge = await script(tabId, {
    func: () => /^just a moment(?:\.{3}|…)?$/i.test(document.title.trim()) ||
      Boolean(document.querySelector("#challenge-running, #cf-challenge-running"))
  });
  if (challenge) {
    run.detached = true;
    throw new Error("JetPunk открыл страницу проверки браузера");
  }
  await script(tabId, { files: ["page.js"] });
}

async function readUntil(run, method, args, accept, timeout = 2500) {
  const deadline = Date.now() + timeout;
  do {
    ensureRunning(run);
    const result = await action(run.tabId, method, args);
    if (accept(result)) return result;
    await wait(120);
  } while (Date.now() < deadline);
  return null;
}

async function verifySavedPoints(run, path) {
  const { tabId } = run;
  const documentStart = () => script(tabId, { func: () => performance.timeOrigin });
  const before = await documentStart();
  await editTab(run, () => chrome.tabs.reload(tabId));
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    ensureRunning(run);
    const tab = await chrome.tabs.get(tabId);
    if (ownPath(tab.pendingUrl || tab.url) !== path) return false;
    if (!tab.pendingUrl && tab.status === "complete" && await documentStart() !== before) {
      await load(run, path);
      const page = await readUntil(run, "inspect", [], page => page?.ready);
      return page?.alreadyFive === true;
    }
    await wait(150);
  }
  return false;
}

async function solveQuiz(run, path, required) {
  const { tabId } = run;
  run.stage = "Открываю квиз";
  await load(run, path);
  const first = await readUntil(run, "inspect", [], page =>
    (required === null && page?.alreadyFive) || (page?.ready && page.format !== "unknown"));
  if (!first) return { status: "skipped", reason: "quiz_controls_missing" };
  if (required === null && !first.featured) return { status: "skipped", reason: "quiz_not_featured" };
  if (required === null && first.alreadyFive) return { status: "done", reason: "already_five", format: first.format, sitePoints: 5 };

  run.stage = "Читаю статистику ответов";
  await load(run, first.statsPath);
  const data = await readUntil(run, "readStats", [first.format, first.answerHeaders], data => data?.rows.length);
  if (!data) return { status: "skipped", reason: "public_answer_stats_missing", format: first.format };

  run.stage = "Прохожу квиз · " + first.format;
  await load(run, path);
  const page = await readUntil(run, "inspect", [], page => page?.ready && page.format === first.format);
  if (!page) return { status: "skipped", reason: "quiz_controls_missing", format: first.format };
  ensureRunning(run);
  if (!await action(tabId, "start", [page.format, data, required])) {
    return { status: "failed", reason: "quiz_already_running", format: page.format };
  }
  const outcome = await readUntil(run, "result", [], Boolean, 200_000);
  if (!outcome) await action(tabId, "stop");
  if (required === null && outcome?.answerScore && outcome.sitePoints == null) {
    run.stage = "Проверяю сохранённые баллы";
    if (await verifySavedPoints(run, path)) {
      return { ...outcome, status: "done", reason: "confirmed_after_reload", sitePoints: 5, format: page.format };
    }
  }
  return { ...(outcome || { status: "failed", reason: "solver_timeout" }), format: page.format };
}

async function runQueue(run) {
  const { tabId } = run;
  const visited = new Set();
  const pages = new Set();
  try {
    await log("Запуск v" + VERSION + " во вкладке " + tabId);
    await load(run, run.currentPath);
    const initial = await action(tabId, "catalogue");
    run.cataloguePath = initial?.kind ? run.currentPath : await action(tabId, "homePath");

    while (run.cataloguePath && !pages.has(run.cataloguePath)) {
      ensureRunning(run);
      const path = run.cataloguePath;
      pages.add(path);
      await load(run, path);
      const page = await readUntil(run, "catalogue", [], page => page?.ready);
      if (!page) throw new Error("Список квизов не загрузился: " + path);
      await log(path + " · квизов: " + page.links.length);

      for (const url of page.links) {
        ensureRunning(run);
        const quizPath = new URL(url, ORIGIN).pathname;
        if (visited.has(quizPath)) continue;
        visited.add(quizPath);
        run.quizPath = url;
        const required = page.badgeRequirements?.[url] ?? null;
        let result;
        try {
          result = await solveQuiz(run, url, required);
        } catch (error) {
          ensureRunning(run);
          if (run.detached) throw error;
          result = { status: "failed", reason: error.message };
        }
        ensureRunning(run);
        if (result.status === "stopped") break;
        if (required === null || result.status === "done") {
          const { [HISTORY_KEY]: history = {} } = await chrome.storage.local.get(HISTORY_KEY);
          history[quizPath] = result.status;
          await chrome.storage.local.set({ [HISTORY_KEY]: history });
        }
        await log(url + " · " + [result.format, result.status, result.reason, result.answerScore].filter(Boolean).join(" · "));
        await wait(250);
      }
      run.quizPath = null;
      if (!page.next) break;
      run.cataloguePath = page.next;
    }
    await log("Очередь квизов завершена");
  } catch (error) {
    await log(run.stopped ? "Остановлено" : "Очередь остановлена: " + error.message);
  } finally {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (!run.detached && ownPath(tab.pendingUrl || tab.url) === run.currentPath) {
        if (run.stopped) await action(tabId, "stop").catch(() => {});
        if (run.cataloguePath && run.cataloguePath !== run.currentPath) {
          await editTab(run, () => chrome.tabs.update(tabId, { url: ORIGIN + run.cataloguePath }), true);
        }
      }
    } catch (error) {
      if (!run.stopped) await log("Исходная вкладка недоступна: " + error.message);
    } finally {
      runState = null;
    }
  }
}

async function start() {
  if (runState) return "Очередь уже работает.";
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  const path = ownPath(active?.url);
  if (!active?.id || !path) return "Откройте JetPunk и запустите расширение в этой вкладке.";
  if (runState) return "Очередь уже работает.";
  const run = { tabId: active.id, currentPath: path, stopped: false, detached: false };
  runState = run;
  runQueue(run).catch(error => console.error(error));
  return "Запущено v" + VERSION + ".";
}

async function stats() {
  const { [HISTORY_KEY]: history = {}, logs = [] } = await chrome.storage.local.get([HISTORY_KEY, "logs"]);
  const totals = { done: 0, unconfirmed: 0, failed: 0, skipped: 0 };
  for (const status of Object.values(history)) {
    if (Object.hasOwn(totals, status)) totals[status]++;
  }
  const state = runState?.stopped ? "Останавливается" : runState ? "Работает" : "Остановлено";
  const current = runState?.quizPath ? "\nКвиз: " + runState.quizPath + "\n" + runState.stage : "";
  return [
    "Версия: " + VERSION + " · " + state + current,
    "Подтверждено 5/5: " + totals.done,
    "100%, баллы не показаны: " + totals.unconfirmed,
    "Ошибки: " + totals.failed,
    "Пропуски: " + totals.skipped,
    "",
    ...logs.slice(-25)
  ].join("\n");
}

chrome.tabs.onRemoved.addListener(tabId => {
  if (runState?.tabId === tabId) runState.stopped = true;
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const commands = {
    START: start,
    STATS: stats,
    STOP: async () => {
      if (!runState) return "Очередь уже остановлена.";
      runState.stopped = true;
      await action(runState.tabId, "stop").catch(() => {});
      return "Остановка запрошена.";
    },
    CLEAR: async () => {
      if (runState) return "Сначала остановите очередь.";
      await chrome.storage.local.remove([HISTORY_KEY, "processed", "failed", "skipped", "logs"]);
      return "История и статистика очищены.";
    }
  };
  if (!Object.hasOwn(commands, message?.type)) return false;
  commands[message.type]().then(
    text => sendResponse({ text }),
    error => sendResponse({ text: "Ошибка: " + error.message })
  );
  return true;
});
