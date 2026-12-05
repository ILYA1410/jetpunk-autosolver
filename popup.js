const status = document.getElementById("status");
document.getElementById("version").textContent = "JetPunk Auto Quiz v" + chrome.runtime.getManifest().version;

async function send(type) {
  try {
    const response = await chrome.runtime.sendMessage({ type });
    status.textContent = response?.text || "The extension did not respond.";
  } catch (error) {
    status.textContent = "Error: " + error.message;
  }
}

document.getElementById("start").onclick = () => send("START");
document.getElementById("stop").onclick = () => send("STOP");
document.getElementById("stats").onclick = () => send("STATS");

document.getElementById("clear").onclick = async () => {
  if (confirm("Clear history and statistics?")) {
    await send("CLEAR");
  }
};

send("STATS");
