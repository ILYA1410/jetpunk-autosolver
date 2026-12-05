const status = document.getElementById("status");
document.getElementById("version").textContent = "JetPunk Auto Quiz v" + chrome.runtime.getManifest().version;

async function send(type) {
  try {
    const response = await chrome.runtime.sendMessage({ type });
    status.textContent = response?.text || "Расширение не ответило.";
  } catch (error) {
    status.textContent = "Ошибка: " + error.message;
  }
}

document.getElementById("start").onclick = () => send("START");
document.getElementById("stop").onclick = () => send("STOP");
document.getElementById("stats").onclick = () => send("STATS");

document.getElementById("clear").onclick = async () => {
  if (confirm("Очистить историю и статистику?")) {
    await send("CLEAR");
  }
};

send("STATS");
