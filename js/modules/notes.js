/**
 * Notes Scratchpad & Card Tab Switcher Module
 * Handles auto-saving scratchpad with live word/char counters, clipboard copy, clear action,
 * and switching Card 3 between Notes and Bookmarks tabs.
 */

import { Storage } from "./storage.js";
import { showToast } from "./toast.js";

export function initNotes() {
  const textarea = document.getElementById("notes-textarea");
  const saveStatus = document.getElementById("notes-save-status");
  const stats = document.getElementById("notes-stats");
  const copyBtn = document.getElementById("notes-copy-btn");
  const clearBtn = document.getElementById("notes-clear-btn");

  const tabBtns = document.querySelectorAll("[data-notes-tab]");
  const notesPanel = document.getElementById("notes-tab-panel");
  const bookmarksPanel = document.getElementById("bookmarks-tab-panel");
  const notesActions = document.getElementById("notes-actions-group");
  const bmActions = document.getElementById("bm-actions-group");
  const bmCountBadge = document.getElementById("bm-count-badge");

  let debounceTimer = null;

  function setActiveCardTab(tabName, persist = true) {
    const isBookmarks = tabName === "bookmarks";
    tabBtns.forEach((btn) => {
      const isActive = btn.dataset.notesTab === tabName;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });

    notesPanel?.classList.toggle("active", !isBookmarks);
    bookmarksPanel?.classList.toggle("active", isBookmarks);

    if (notesActions) notesActions.style.display = isBookmarks ? "none" : "flex";
    if (bmActions) bmActions.style.display = isBookmarks ? "flex" : "none";
    if (saveStatus) saveStatus.style.display = isBookmarks ? "none" : "inline";
    if (bmCountBadge) bmCountBadge.style.display = isBookmarks ? "inline-flex" : "none";

    if (persist) {
      Storage.set({ notesCardTab: tabName });
    }
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      setActiveCardTab(btn.dataset.notesTab);
    });
  });

  function updateStats(text) {
    const chars = text.length;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    stats.textContent = `${words} word${words === 1 ? "" : "s"} · ${chars} char${chars === 1 ? "" : "s"}`;
  }

  Storage.get(["quickNotes", "notesCardTab"]).then((data) => {
    if (data.quickNotes !== undefined) {
      textarea.value = data.quickNotes;
      updateStats(data.quickNotes);
    }
    if (data.notesCardTab === "bookmarks" || data.notesCardTab === "notes") {
      setActiveCardTab(data.notesCardTab, false);
    }
  });

  textarea.addEventListener("input", () => {
    saveStatus.textContent = "Saving...";
    saveStatus.classList.add("saving");
    updateStats(textarea.value);

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      Storage.set({ quickNotes: textarea.value }).then(() => {
        saveStatus.textContent = "Saved";
        saveStatus.classList.remove("saving");
      });
    }, 400);
  });

  copyBtn.addEventListener("click", async () => {
    if (!textarea.value.trim()) {
      showToast("Note is empty");
      return;
    }
    try {
      await navigator.clipboard.writeText(textarea.value);
      showToast("Notes copied to clipboard!");
    } catch {
      showToast("Unable to copy");
    }
  });

  clearBtn.addEventListener("click", () => {
    if (!textarea.value.trim()) return;
    if (confirm("Clear all notes?")) {
      textarea.value = "";
      updateStats("");
      Storage.set({ quickNotes: "" });
      showToast("Notes cleared");
    }
  });
}
