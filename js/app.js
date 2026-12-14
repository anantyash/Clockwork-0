/**
 * Chronos Tab - Main Application Entry Point
 * Initializes all dashboard modules.
 */

import { initClockAndCountdown } from "./modules/clock.js";
import { initStopwatch } from "./modules/stopwatch.js";
import { initFavicons } from "./modules/favicons.js";
import { initCalendar } from "./modules/calendar.js";
import { initTodos } from "./modules/todos.js";
import { initNotes } from "./modules/notes.js";
import { initBookmarks } from "./modules/bookmarks.js";

document.addEventListener("DOMContentLoaded", () => {
  initClockAndCountdown();
  initStopwatch();
  initFavicons();
  initCalendar();
  initTodos();
  initNotes();
  initBookmarks();
});
