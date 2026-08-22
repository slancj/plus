import { invoke } from "@tauri-apps/api/core";

let editorEl: HTMLTextAreaElement | null;
let filePathEl: HTMLElement | null;

function setPath(path: string | null) {
  if (filePathEl) {
    filePathEl.textContent = path ?? "Untitled";
  }
}

async function openFile() {
  const result = await invoke<[string, string] | null>("open_file");
  if (result && editorEl) {
    setPath(result[0]);
    editorEl.value = result[1];
  }
}

async function saveFile() {
  if (!editorEl) return;
  const path = await invoke<string | null>("save_file", {
    contents: editorEl.value,
  });
  if (path) {
    setPath(path);
  }
}

window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
    e.preventDefault();
    openFile();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    saveFile();
  }
});

window.addEventListener("DOMContentLoaded", () => {
  editorEl = document.querySelector("#editor");
  filePathEl = document.querySelector("#file-path");
  document.querySelector("#open-btn")?.addEventListener("click", openFile);
  document.querySelector("#save-btn")?.addEventListener("click", saveFile);
});
