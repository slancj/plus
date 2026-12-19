import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { basicSetup, EditorView } from "codemirror";
import { Compartment, EditorState } from "@codemirror/state";
import { indentUnit } from "@codemirror/language";
import { indentWithTab } from "@codemirror/commands";
import { keymap } from "@codemirror/view";

let view: EditorView | null = null;
let filePathEl: HTMLElement | null;
let posEl: HTMLElement | null;
let countsEl: HTMLElement | null;

const wrapComp = new Compartment();
const fontComp = new Compartment();

let filePath: string | null = null;
let diskMtime: number | null = null;
let dirty = false;
let fontSize = 14;
let wrapped = true;
let checkingDisk = false;

function fileName(): string {
  if (!filePath) return "Untitled";
  const idx = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  return idx === -1 ? filePath : filePath.slice(idx + 1);
}

function updateTitle() {
  document.title = `${dirty ? "• " : ""}${fileName()} — Text Editor`;
  if (filePathEl) {
    filePathEl.textContent = `${dirty ? "● " : ""}${filePath ?? "Untitled"}`;
  }
}

function setDirty(value: boolean) {
  dirty = value;
  updateTitle();
}

function setPath(path: string | null) {
  filePath = path;
  diskMtime = null;
  updateTitle();
}

async function confirmDiscard(): Promise<boolean> {
  return !dirty || window.confirm(`Discard unsaved changes to ${fileName()}?`);
}

function getText(): string {
  return view ? view.state.doc.toString() : "";
}

function setText(text: string) {
  if (!view) return;
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
  });
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function updateCounts() {
  if (!countsEl) return;
  const text = getText();
  countsEl.textContent = `${text.length} chars · ${countWords(text)} words`;
}

function updateCursorPos() {
  if (!view || !posEl) return;
  const head = view.state.selection.main.head;
  const line = view.state.doc.lineAt(head);
  posEl.textContent = `Ln ${line.number}, Col ${head - line.from + 1}`;
}

async function loadFile(path: string) {
  try {
    const file = await invoke<{ contents: string; mtime: number }>("read_file", {
      path,
    });
    setText(file.contents);
    setPath(path);
    diskMtime = file.mtime;
    setDirty(false);
    updateCounts();
  } catch (err) {
    window.alert(`Could not open file:\n${err}`);
  }
}

async function newFile() {
  if (!(await confirmDiscard())) return;
  setText("");
  setPath(null);
  setDirty(false);
  updateCounts();
}

async function openFile() {
  if (!(await confirmDiscard())) return;
  const path = await invoke<string | null>("pick_open_path");
  if (path) await loadFile(path);
}

async function saveFile(forceDialog = false): Promise<boolean> {
  let path = filePath;
  if (!path || forceDialog) {
    path = await invoke<string | null>("pick_save_path");
    if (!path) return false;
  }

  const currentMtime = await invoke<number | null>("stat_file", { path });
  if (
    !forceDialog &&
    currentMtime !== null &&
    diskMtime !== null &&
    currentMtime !== diskMtime &&
    !window.confirm(
      `${fileName()} was modified on disk. Save anyway and overwrite external changes?`,
    )
  ) {
    return false;
  }
  if (
    forceDialog &&
    currentMtime !== null &&
    !window.confirm(`${fileName()} already exists. Overwrite?`)
  ) {
    return false;
  }

  try {
    const newMtime = await invoke<number>("write_file", {
      path,
      contents: getText(),
    });
    setPath(path);
    diskMtime = newMtime;
    setDirty(false);
    return true;
  } catch (err) {
    window.alert(`Could not save file:\n${err}`);
    return false;
  }
}

async function checkExternalChange() {
  if (!filePath || dirty || checkingDisk || diskMtime === null) return;
  checkingDisk = true;
  try {
    const current = await invoke<number | null>("stat_file", { path: filePath });
    if (current !== null && current !== diskMtime) {
      if (window.confirm(`${fileName()} was modified on disk. Reload?`)) {
        await loadFile(filePath);
      } else {
        diskMtime = current;
      }
    }
  } finally {
    checkingDisk = false;
  }
}

function fontTheme() {
  return EditorView.theme({ "&": { fontSize: `${fontSize}px` } });
}

function applyFontSize(delta?: number) {
  fontSize = delta ? Math.min(32, Math.max(10, fontSize + delta)) : 14;
  view?.dispatch({ effects: fontComp.reconfigure(fontTheme()) });
}

function applyWrap() {
  view?.dispatch({
    effects: wrapComp.reconfigure(wrapped ? EditorView.lineWrapping : []),
  });
  const btn = document.querySelector("#wrap-btn");
  if (btn) btn.textContent = `Wrap: ${wrapped ? "On" : "Off"}`;
}

function makeTheme(dark: boolean) {
  return EditorView.theme(
    {
      "&": {
        color: dark ? "#f6f6f6" : "#0f0f0f",
        backgroundColor: dark ? "#2f2f2f" : "#f6f6f6",
      },
      ".cm-gutters": {
        color: dark ? "#777777" : "#999999",
        backgroundColor: dark ? "#2f2f2f" : "#f6f6f6",
        border: "none",
      },
      ".cm-activeLine": { backgroundColor: dark ? "#3a3a3a55" : "#00000008" },
      ".cm-activeLineGutter": {
        backgroundColor: dark ? "#3a3a3a55" : "#00000008",
      },
      "&.cm-focused": { outline: "none" },
    },
    { dark },
  );
}

window.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;
  const key = e.key.toLowerCase();
  if (key === "n") {
    e.preventDefault();
    newFile();
  } else if (key === "o") {
    e.preventDefault();
    openFile();
  } else if (key === "s") {
    e.preventDefault();
    void saveFile(e.shiftKey);
  } else if (key === "=" || key === "+") {
    e.preventDefault();
    applyFontSize(2);
  } else if (key === "-") {
    e.preventDefault();
    applyFontSize(-2);
  } else if (key === "0") {
    e.preventDefault();
    applyFontSize();
  }
});

const appWindow = getCurrentWebviewWindow();

appWindow.onCloseRequested(async (event) => {
  if (
    dirty &&
    !window.confirm(`${fileName()} has unsaved changes. Close anyway?`)
  ) {
    event.preventDefault();
    return;
  }
  await appWindow.destroy();
});

appWindow.onDragDropEvent(async (event) => {
  if (event.payload.type !== "drop") return;
  const path = event.payload.paths[0];
  if (!path) return;
  if (await confirmDiscard()) await loadFile(path);
});

window.addEventListener("focus", checkExternalChange);
setInterval(checkExternalChange, 3000);

window.addEventListener("DOMContentLoaded", () => {
  filePathEl = document.querySelector("#file-path");
  posEl = document.querySelector("#status-pos");
  countsEl = document.querySelector("#status-counts");

  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;

  view = new EditorView({
    parent: document.querySelector("#editor") as HTMLElement,
    state: EditorState.create({
      doc: "",
      extensions: [
        basicSetup,
        keymap.of([indentWithTab]),
        indentUnit.of("  "),
        makeTheme(dark),
        fontComp.of(fontTheme()),
        wrapComp.of(EditorView.lineWrapping),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            setDirty(true);
            updateCounts();
          }
          if (update.selectionSet || update.docChanged) {
            updateCursorPos();
          }
        }),
      ],
    }),
  });

  document.querySelector("#new-btn")?.addEventListener("click", newFile);
  document.querySelector("#open-btn")?.addEventListener("click", openFile);
  document
    .querySelector("#save-btn")
    ?.addEventListener("click", () => void saveFile());
  document
    .querySelector("#save-as-btn")
    ?.addEventListener("click", () => void saveFile(true));
  document
    .querySelector("#zoom-in-btn")
    ?.addEventListener("click", () => applyFontSize(2));
  document
    .querySelector("#zoom-out-btn")
    ?.addEventListener("click", () => applyFontSize(-2));
  document.querySelector("#wrap-btn")?.addEventListener("click", () => {
    wrapped = !wrapped;
    applyWrap();
  });

  updateCounts();
});
