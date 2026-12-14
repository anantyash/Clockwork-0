/**
 * Bookmarks Manager Module
 * Paste URLs with automatic page SEO title extraction, Favicon previews,
 * optional user-created editable groups, drag-and-drop grouping/ungrouping,
 * and adaptive 2x2 / 4x4 favicon-only grid when a group has more than 2 links.
 */

import { Storage } from "./storage.js";
import { showToast } from "./toast.js";
import {
  ICONS,
  normalizeUrl,
  extractDomain,
  getFallbackTitleFromUrl,
  createFaviconElement,
  fetchSeoTitle,
  createActionButton,
  createInlineEditor,
} from "./uiUtils.js";

const STORAGE_KEY = "bookmarksData";

function createDefaultState() {
  return {
    groups: [],
    items: [],
  };
}

export function initBookmarks() {
  const form = document.getElementById("bm-form");
  const urlInput = document.getElementById("bm-url-input");
  const groupSelect = document.getElementById("bm-group-select");
  const newGroupBtn = document.getElementById("bm-new-group-btn");
  const newGroupRow = document.getElementById("bm-new-group-row");
  const listWrap = document.querySelector(".bm-list-wrap");
  const ungroupedList = document.getElementById("bm-ungrouped-list");
  const groupsContainer = document.getElementById("bm-groups-container");
  const countBadge = document.getElementById("bm-count-badge");
  const emptyState = document.getElementById("bm-empty");

  const delModal = document.getElementById("bm-delete-group-modal");
  const delModalMsg = document.getElementById("bm-del-modal-msg");
  const delModalClose = document.getElementById("bm-del-modal-close");
  const delModalCancel = document.getElementById("bm-del-modal-cancel");
  const delModalUngroup = document.getElementById("bm-del-modal-ungroup");
  const delModalDeleteAll = document.getElementById("bm-del-modal-delete-all");

  if (!form || !groupsContainer || !ungroupedList) return;

  let state = createDefaultState();
  let editingGroupId = null;
  let isCreatingGroup = false;
  let draggedItemId = null;
  let pendingDeleteGroupId = null;
  const pendingFetches = new Set();

  function closeDeleteGroupModal() {
    pendingDeleteGroupId = null;
    delModal?.classList.remove("open");
  }

  function openDeleteGroupModal(group, groupItems) {
    if (!delModal) return;
    pendingDeleteGroupId = group.id;

    if (groupItems.length > 0) {
      if (delModalMsg) {
        delModalMsg.textContent = `What would you like to do with "${group.name}" and its ${groupItems.length} link${groupItems.length === 1 ? "" : "s"}?`;
      }
      if (delModalUngroup) delModalUngroup.style.display = "inline-flex";
      if (delModalDeleteAll) delModalDeleteAll.textContent = "Delete Whole Group";
    } else {
      if (delModalMsg) {
        delModalMsg.textContent = `Delete empty group "${group.name}"?`;
      }
      if (delModalUngroup) delModalUngroup.style.display = "none";
      if (delModalDeleteAll) delModalDeleteAll.textContent = "Delete Group";
    }

    delModal.classList.add("open");
  }

  function executeDeleteGroup(mode) {
    if (!pendingDeleteGroupId) return;
    const group = state.groups.find((g) => g.id === pendingDeleteGroupId);
    if (!group) {
      closeDeleteGroupModal();
      return;
    }

    const groupItems = state.items.filter((item) => item.groupId === group.id);

    if (mode === "ungroup") {
      state.items.forEach((item) => {
        if (item.groupId === group.id) {
          item.groupId = null;
        }
      });
      state.groups = state.groups.filter((g) => g.id !== group.id);
      if (editingGroupId === group.id) editingGroupId = null;
      closeDeleteGroupModal();
      saveState();
      showToast(
        `Ungrouped ${groupItems.length} link${groupItems.length === 1 ? "" : "s"} from "${group.name}"`,
      );
    } else if (mode === "delete-all") {
      const groupItemIds = new Set(groupItems.map((item) => item.id));
      groupItems.forEach((item) => pendingFetches.delete(item.id));
      state.items = state.items.filter(
        (item) => item.groupId !== group.id && !groupItemIds.has(item.id),
      );
      state.groups = state.groups.filter((g) => g.id !== group.id);
      if (editingGroupId === group.id) editingGroupId = null;
      closeDeleteGroupModal();
      saveState();
      showToast(
        groupItems.length > 0
          ? `Deleted "${group.name}" and ${groupItems.length} link${groupItems.length === 1 ? "" : "s"}`
          : `Removed group "${group.name}"`,
      );
    }
  }

  delModalClose?.addEventListener("click", closeDeleteGroupModal);
  delModalCancel?.addEventListener("click", closeDeleteGroupModal);
  delModal?.addEventListener("click", (e) => {
    if (e.target === delModal) closeDeleteGroupModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && delModal?.classList.contains("open")) {
      closeDeleteGroupModal();
    }
  });
  delModalUngroup?.addEventListener("click", () => executeDeleteGroup("ungroup"));
  delModalDeleteAll?.addEventListener("click", () => executeDeleteGroup("delete-all"));

  // Shared floating tooltip so hovered favicons never clip inside scroll containers
  let floatingTooltip = document.getElementById("bm-floating-tooltip");
  if (!floatingTooltip) {
    floatingTooltip = document.createElement("div");
    floatingTooltip.id = "bm-floating-tooltip";
    floatingTooltip.className = "bm-floating-tooltip";
    floatingTooltip.setAttribute("role", "tooltip");
    document.body.appendChild(floatingTooltip);
  }

  function showTooltip(targetEl, text) {
    if (!floatingTooltip || !text || draggedItemId) return;
    floatingTooltip.textContent = text;
    floatingTooltip.classList.add("visible");

    const rect = targetEl.getBoundingClientRect();
    const tipRect = floatingTooltip.getBoundingClientRect();

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tipRect.width - 8));

    let top = rect.top - tipRect.height - 8;
    if (top < 8) {
      top = rect.bottom + 8;
    }

    floatingTooltip.style.left = `${left}px`;
    floatingTooltip.style.top = `${top}px`;
  }

  function hideTooltip() {
    floatingTooltip?.classList.remove("visible");
  }

  listWrap?.addEventListener("scroll", hideTooltip, { passive: true });

  function sanitizeForStorage() {
    return {
      groups: state.groups,
      items: state.items,
    };
  }

  function saveState(shouldRender = true) {
    Storage.set({ [STORAGE_KEY]: sanitizeForStorage() });
    if (shouldRender) render();
  }

  function updateBadge() {
    if (countBadge) {
      countBadge.textContent = String(state.items.length);
    }
  }

  function renderGroupSelect() {
    if (!groupSelect) return;

    if (state.groups.length === 0) {
      groupSelect.style.display = "none";
      groupSelect.innerHTML = "";
      return;
    }

    const prevSelected = groupSelect.value;
    groupSelect.style.display = "block";
    groupSelect.innerHTML = "";

    // Always default to Ungrouped so links are not grouped unless explicitly requested
    const ungroupedOpt = document.createElement("option");
    ungroupedOpt.value = "";
    ungroupedOpt.textContent = "No Group";
    groupSelect.appendChild(ungroupedOpt);

    state.groups.forEach((group) => {
      const opt = document.createElement("option");
      opt.value = group.id;
      opt.textContent = group.name;
      if (prevSelected && group.id === prevSelected) {
        opt.selected = true;
      }
      groupSelect.appendChild(opt);
    });
  }

  function renderNewGroupCreator() {
    if (!newGroupRow) return;
    newGroupRow.innerHTML = "";

    if (!isCreatingGroup) {
      newGroupRow.style.display = "none";
      return;
    }

    newGroupRow.style.display = "flex";
    const { inputEl, actionsEl } = createInlineEditor({
      initialValue: "",
      maxLength: 40,
      placeholder: "New group name (e.g. Work, Docs)...",
      ariaLabel: "New bookmark group name",
      onSave: (val) => {
        const name = val.trim();
        if (!name) {
          showToast("Group name cannot be empty");
          inputEl.focus();
          return;
        }
        const duplicate = state.groups.some(
          (g) => g.name.toLowerCase() === name.toLowerCase(),
        );
        if (duplicate) {
          showToast("A group with this name already exists");
          inputEl.focus();
          return;
        }
        const newGroup = {
          id: `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          name,
          collapsed: false,
        };
        state.groups.push(newGroup);
        isCreatingGroup = false;
        saveState();
        showToast(`Group "${name}" created — drag links or select to group`);
      },
      onCancel: () => {
        isCreatingGroup = false;
        renderNewGroupCreator();
      },
    });

    newGroupRow.appendChild(inputEl);
    newGroupRow.appendChild(actionsEl);
  }

  function clearDragHighlights() {
    hideTooltip();
    listWrap?.querySelectorAll(".bm-item, .bm-tile").forEach((el) => {
      el.classList.remove("drag-over-top", "drag-over-bottom");
    });
    groupsContainer.querySelectorAll(".bm-group").forEach((el) => {
      el.classList.remove("drag-over-group");
    });
    ungroupedList.classList.remove("drag-over-ungrouped");
  }

  function moveBookmark(
    itemId,
    targetGroupId,
    beforeItemId = null,
    insertAfter = false,
  ) {
    const fromIdx = state.items.findIndex((i) => i.id === itemId);
    if (fromIdx === -1) return;

    const [moved] = state.items.splice(fromIdx, 1);
    moved.groupId = targetGroupId || null;

    if (beforeItemId) {
      let targetIdx = state.items.findIndex((i) => i.id === beforeItemId);
      if (targetIdx !== -1) {
        if (insertAfter) targetIdx += 1;
        state.items.splice(targetIdx, 0, moved);
      } else {
        state.items.push(moved);
      }
    } else if (moved.groupId) {
      const firstInGroup = state.items.findIndex(
        (i) => i.groupId === moved.groupId,
      );
      if (firstInGroup !== -1) {
        state.items.splice(firstInGroup, 0, moved);
      } else {
        state.items.push(moved);
      }
    } else {
      state.items.unshift(moved);
    }

    if (moved.groupId) {
      const targetGroup = state.groups.find((g) => g.id === moved.groupId);
      if (targetGroup) targetGroup.collapsed = false;
    }

    saveState();
  }

  function attachItemDragHandlers(el, item) {
    el.draggable = true;

    el.addEventListener("dragstart", (e) => {
      draggedItemId = item.id;
      hideTooltip();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", item.id);
      requestAnimationFrame(() => el.classList.add("dragging"));
    });

    el.addEventListener("dragend", () => {
      draggedItemId = null;
      el.classList.remove("dragging");
      clearDragHighlights();
    });

    el.addEventListener("dragover", (e) => {
      if (!draggedItemId || draggedItemId === item.id) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";

      const rect = el.getBoundingClientRect();
      const isBefore = el.classList.contains("bm-tile")
        ? e.clientX < rect.left + rect.width / 2
        : e.clientY < rect.top + rect.height / 2;

      el.classList.toggle("drag-over-top", isBefore);
      el.classList.toggle("drag-over-bottom", !isBefore);
    });

    el.addEventListener("dragleave", (e) => {
      if (!el.contains(e.relatedTarget)) {
        el.classList.remove("drag-over-top", "drag-over-bottom");
      }
    });

    el.addEventListener("drop", (e) => {
      if (!draggedItemId || draggedItemId === item.id) return;
      e.preventDefault();
      e.stopPropagation();
      clearDragHighlights();

      const rect = el.getBoundingClientRect();
      const insertAfter = el.classList.contains("bm-tile")
        ? e.clientX >= rect.left + rect.width / 2
        : e.clientY >= rect.top + rect.height / 2;

      moveBookmark(draggedItemId, item.groupId || null, item.id, insertAfter);
    });
  }

  /**
   * Standard list row used for ungrouped links or groups with <= 2 items
   */
  function renderBookmarkRow(item) {
    const li = document.createElement("li");
    li.className = "todo-item bm-item";
    li.dataset.id = item.id;

    const left = document.createElement("div");
    left.className = "todo-item-left bm-item-left";

    const dragHandle = document.createElement("span");
    dragHandle.className = "todo-drag-handle";
    dragHandle.title =
      state.groups.length > 0
        ? "Drag to reorder or move into a group"
        : "Drag to reorder";
    dragHandle.setAttribute("aria-label", "Drag bookmark");
    dragHandle.innerHTML = ICONS.dragHandle;

    const favBox = document.createElement("span");
    favBox.className = "bm-favicon";
    favBox.appendChild(
      createFaviconElement(item.url, item.title, "fav-fallback-letter"),
    );

    const pageTitle = item.title || getFallbackTitleFromUrl(item.url);

    const link = document.createElement("a");
    link.className = "bm-link";
    link.href = item.url;
    link.title = `${pageTitle}\n${item.url}`;

    const titleSpan = document.createElement("span");
    titleSpan.className = "bm-link-title";
    if (pendingFetches.has(item.id)) {
      titleSpan.classList.add("is-fetching");
      titleSpan.textContent = `Fetching page title · ${pageTitle}`;
    } else {
      titleSpan.textContent = pageTitle;
    }

    // const domainSpan = document.createElement("span");
    // domainSpan.className = "bm-link-domain";
    // domainSpan.textContent = extractDomain(item.url).replace(/^www\./, "");

    link.appendChild(titleSpan);
    // link.appendChild(domainSpan);

    left.appendChild(dragHandle);
    left.appendChild(favBox);
    left.appendChild(link);

    const actions = document.createElement("div");
    actions.className = "todo-actions";

    const copyBtn = createActionButton({
      className: "bm-copy-btn",
      title: "Copy URL",
      ariaLabel: "Copy URL",
      iconHtml: ICONS.copy,
      onClick: async () => {
        try {
          await navigator.clipboard.writeText(item.url);
          showToast("URL copied!");
        } catch {
          showToast("Unable to copy URL");
        }
      },
    });

    const deleteBtn = createActionButton({
      className: "todo-delete-btn",
      title: "Remove Bookmark",
      ariaLabel: "Remove Bookmark",
      iconHtml: ICONS.delete,
      onClick: () => {
        state.items = state.items.filter((i) => i.id !== item.id);
        saveState();
      },
    });

    actions.appendChild(copyBtn);
    actions.appendChild(deleteBtn);

    li.appendChild(left);
    li.appendChild(actions);

    attachItemDragHandlers(li, item);
    return li;
  }

  /**
   * Compact favicon-only tile used when a group has more than 2 bookmarks.
   * Hover displays the respective page title in a smart floating tooltip.
   */
  function renderFaviconTile(item) {
    const tile = document.createElement("div");
    tile.className = "bm-tile";
    tile.dataset.id = item.id;

    const pageTitle = item.title || getFallbackTitleFromUrl(item.url);
    const displayTooltip = pendingFetches.has(item.id)
      ? `Fetching page title · ${pageTitle}`
      : pageTitle;

    const anchor = document.createElement("a");
    anchor.className = "bm-tile-link";
    anchor.href = item.url;
    anchor.setAttribute("aria-label", displayTooltip);

    const favBox = document.createElement("span");
    favBox.className = "bm-favicon bm-tile-favicon";
    favBox.appendChild(
      createFaviconElement(item.url, pageTitle, "fav-fallback-letter"),
    );
    anchor.appendChild(favBox);

    const delBtn = createActionButton({
      className: "bm-tile-del",
      title: "Remove Bookmark",
      ariaLabel: "Remove Bookmark",
      iconHtml: ICONS.delete,
      onClick: () => {
        hideTooltip();
        state.items = state.items.filter((i) => i.id !== item.id);
        saveState();
      },
    });

    tile.addEventListener("mouseenter", () =>
      showTooltip(tile, displayTooltip),
    );
    tile.addEventListener("mouseleave", hideTooltip);
    anchor.addEventListener("focus", () => showTooltip(tile, displayTooltip));
    anchor.addEventListener("blur", hideTooltip);

    tile.appendChild(anchor);
    tile.appendChild(delBtn);

    attachItemDragHandlers(tile, item);
    return tile;
  }

  function getSmartGridConfig(itemCount) {
    if (itemCount <= 4) {
      return { cols: 2, variantClass: "is-grid-2x2" };
    }
    if (itemCount <= 16) {
      return { cols: 4, variantClass: "is-grid-4x4" };
    }
    return { cols: 5, variantClass: "is-grid-4x4" };
  }

  function renderGroup(group, groupItems) {
    const isFaviconGridMode = !group.collapsed && groupItems.length > 2;
    const gridConfig = isFaviconGridMode
      ? getSmartGridConfig(groupItems.length)
      : null;

    const groupEl = document.createElement("div");
    groupEl.className = [
      "bm-group",
      group.collapsed ? "collapsed" : "",
      gridConfig ? gridConfig.variantClass : "",
    ]
      .filter(Boolean)
      .join(" ");
    groupEl.dataset.groupId = group.id;

    const header = document.createElement("div");
    header.className = "bm-group-header";

    if (editingGroupId === group.id) {
      header.classList.add("is-editing");
      const { inputEl, actionsEl } = createInlineEditor({
        initialValue: group.name,
        maxLength: 40,
        placeholder: "Group name...",
        ariaLabel: "Edit group name",
        onSave: (val) => {
          const trimmed = val.trim();
          if (!trimmed) {
            showToast("Group name cannot be empty");
            inputEl.focus();
            return;
          }
          group.name = trimmed;
          editingGroupId = null;
          saveState();
          showToast("Group renamed");
        },
        onCancel: () => {
          editingGroupId = null;
          render();
        },
      });
      header.appendChild(inputEl);
      header.appendChild(actionsEl);
    } else {
      const left = document.createElement("div");
      left.className = "bm-group-left";

      const chevron = document.createElement("span");
      chevron.className = "bm-group-chevron";
      chevron.innerHTML = ICONS.chevron;

      const nameSpan = document.createElement("span");
      nameSpan.className = "bm-group-name";
      nameSpan.textContent = group.name;
      nameSpan.title = `${group.name} · Click to toggle, double-click to rename`;

      nameSpan.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        editingGroupId = group.id;
        render();
      });

      const countSpan = document.createElement("span");
      countSpan.className = "bm-group-count";
      countSpan.textContent = String(groupItems.length);

      left.appendChild(chevron);
      left.appendChild(nameSpan);
      left.appendChild(countSpan);

      const actions = document.createElement("div");
      actions.className = "todo-actions bm-group-actions";

      const editGroupBtn = createActionButton({
        className: "todo-edit-btn",
        title: "Rename Group",
        ariaLabel: "Rename Group",
        iconHtml: ICONS.edit,
        onClick: () => {
          editingGroupId = group.id;
          render();
        },
      });

      const delGroupBtn = createActionButton({
        className: "todo-delete-btn",
        title: "Delete Group",
        ariaLabel: "Delete Group",
        iconHtml: ICONS.delete,
        onClick: () => openDeleteGroupModal(group, groupItems),
      });

      actions.appendChild(editGroupBtn);
      actions.appendChild(delGroupBtn);

      header.appendChild(left);
      header.appendChild(actions);

      header.addEventListener("click", () => {
        group.collapsed = !group.collapsed;
        saveState();
      });
    }

    // Drop target to move links into this group
    groupEl.addEventListener("dragover", (e) => {
      if (!draggedItemId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      groupEl.classList.add("drag-over-group");
    });

    groupEl.addEventListener("dragleave", (e) => {
      if (!groupEl.contains(e.relatedTarget)) {
        groupEl.classList.remove("drag-over-group");
      }
    });

    groupEl.addEventListener("drop", (e) => {
      if (!draggedItemId) return;
      e.preventDefault();
      clearDragHighlights();
      moveBookmark(draggedItemId, group.id);
    });

    groupEl.appendChild(header);

    if (!group.collapsed) {
      if (groupItems.length === 0) {
        const emptyList = document.createElement("ul");
        emptyList.className = "todo-list bm-list";
        const emptyHint = document.createElement("li");
        emptyHint.className = "bm-group-empty";
        emptyHint.textContent =
          "Drag bookmarks here or choose this group above";
        emptyList.appendChild(emptyHint);
        groupEl.appendChild(emptyList);
      } else if (groupItems.length <= 2) {
        const list = document.createElement("ul");
        list.className = "todo-list bm-list";
        groupItems.forEach((item) => {
          list.appendChild(renderBookmarkRow(item));
        });
        groupEl.appendChild(list);
      } else {
        // Smart favicon-only grid (2x2 or 4x4+) when group has > 2 items
        const grid = document.createElement("div");
        grid.className = "bm-favicon-grid";
        grid.style.setProperty("--bm-cols", String(gridConfig.cols));
        grid.dataset.cols = String(gridConfig.cols);
        groupItems.forEach((item) => {
          grid.appendChild(renderFaviconTile(item));
        });
        groupEl.appendChild(grid);
      }
    }

    return groupEl;
  }

  function render() {
    hideTooltip();
    updateBadge();
    renderGroupSelect();
    renderNewGroupCreator();

    ungroupedList.innerHTML = "";
    groupsContainer.innerHTML = "";

    const validGroupIds = new Set(state.groups.map((g) => g.id));
    const groupedMap = new Map();
    state.groups.forEach((g) => groupedMap.set(g.id, []));

    const ungroupedItems = [];
    state.items.forEach((item) => {
      if (item.groupId && validGroupIds.has(item.groupId)) {
        groupedMap.get(item.groupId).push(item);
      } else {
        item.groupId = null;
        ungroupedItems.push(item);
      }
    });

    // Render user-created groups (only if user created any)
    if (state.groups.length > 0) {
      groupsContainer.style.display = "flex";
      state.groups.forEach((group) => {
        groupsContainer.appendChild(
          renderGroup(group, groupedMap.get(group.id) || []),
        );
      });
    } else {
      groupsContainer.style.display = "none";
    }

    // Render ungrouped bookmarks cleanly below/standalone
    if (ungroupedItems.length > 0) {
      ungroupedList.style.display = "flex";
      ungroupedItems.forEach((item) => {
        ungroupedList.appendChild(renderBookmarkRow(item));
      });
    } else if (state.groups.length > 0 && state.items.length > 0) {
      // Keep a compact drop target when all bookmarks are inside groups so user can drag out to ungroup
      ungroupedList.style.display = "flex";
      const dropHint = document.createElement("li");
      dropHint.className = "bm-ungroup-dropzone";
      dropHint.textContent = "Drop here to ungroup";
      ungroupedList.appendChild(dropHint);
    } else {
      ungroupedList.style.display = "none";
    }

    if (emptyState) {
      const showEmpty = state.items.length === 0 && state.groups.length === 0;
      emptyState.style.display = showEmpty ? "flex" : "none";
    }
  }

  // Allow dropping a grouped bookmark onto the ungrouped list to ungroup it
  ungroupedList.addEventListener("dragover", (e) => {
    if (!draggedItemId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    ungroupedList.classList.add("drag-over-ungrouped");
  });

  ungroupedList.addEventListener("dragleave", (e) => {
    if (!ungroupedList.contains(e.relatedTarget)) {
      ungroupedList.classList.remove("drag-over-ungrouped");
    }
  });

  ungroupedList.addEventListener("drop", (e) => {
    if (!draggedItemId) return;
    e.preventDefault();
    clearDragHighlights();
    moveBookmark(draggedItemId, null);
  });

  async function resolveBookmarkTitle(bookmarkId, url) {
    pendingFetches.add(bookmarkId);
    render();

    const { title: pageTitle, resolved } = await fetchSeoTitle(url);
    pendingFetches.delete(bookmarkId);

    const existing = state.items.find((i) => i.id === bookmarkId);
    if (existing) {
      existing.title = pageTitle;
      existing.titleResolved = resolved;
      existing.updated_at = new Date().toISOString();
    }
    saveState();
  }

  // Handle pasting & adding a URL
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const raw = urlInput?.value || "";
    const normalized = normalizeUrl(raw);
    if (!normalized) {
      showToast("Please paste a valid URL (e.g. https://github.com)");
      urlInput?.focus();
      return;
    }

    // Prevent duplicate URLs (compare canonical URLs without trailing slash differences)
    const canonicalIncoming = normalized.replace(/\/+$/, "");
    const duplicate = state.items.find(
      (item) => (item.url || "").replace(/\/+$/, "") === canonicalIncoming,
    );
    if (duplicate) {
      const existingGroup = duplicate.groupId
        ? state.groups.find((g) => g.id === duplicate.groupId)
        : null;
      showToast(
        existingGroup
          ? `This link is already present in "${existingGroup.name}"`
          : "This link is already present",
      );
      urlInput?.focus();
      urlInput?.select();
      return;
    }

    // Never group unless user has explicitly chosen a group
    const chosenGroupId =
      groupSelect &&
      groupSelect.style.display !== "none" &&
      groupSelect.value &&
      state.groups.some((g) => g.id === groupSelect.value)
        ? groupSelect.value
        : null;

    if (chosenGroupId) {
      const grp = state.groups.find((g) => g.id === chosenGroupId);
      if (grp) grp.collapsed = false;
    }

    const bookmarkId = `bm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const newBookmark = {
      id: bookmarkId,
      url: normalized,
      title: getFallbackTitleFromUrl(normalized),
      titleResolved: false,
      groupId: chosenGroupId,
      created_at: new Date().toISOString(),
    };

    state.items.unshift(newBookmark);
    if (urlInput) urlInput.value = "";
    saveState(false);

    // Fetch respective page SEO title asynchronously
    await resolveBookmarkTitle(bookmarkId, normalized);
  });

  newGroupBtn?.addEventListener("click", () => {
    isCreatingGroup = !isCreatingGroup;
    renderNewGroupCreator();
  });

  // Load saved bookmarks
  Storage.get(STORAGE_KEY).then((data) => {
    if (data[STORAGE_KEY]) {
      const saved = data[STORAGE_KEY];
      let loadedGroups = Array.isArray(saved.groups) ? saved.groups : [];
      const loadedItems = Array.isArray(saved.items) ? saved.items : [];

      // Clean up auto-created default group from earlier version if still empty & unused
      if (
        loadedGroups.length === 1 &&
        loadedGroups[0].id === "grp_general" &&
        loadedGroups[0].name === "General" &&
        !loadedItems.some((i) => i.groupId === "grp_general")
      ) {
        loadedGroups = [];
      }

      state = {
        groups: loadedGroups,
        items: loadedItems,
      };
    }
    render();

    // Retry fetching titles for previously saved links that only got domain fallbacks
    state.items.forEach((item) => {
      const looksLikeFallback =
        item.titleResolved === false ||
        (!item.titleResolved &&
          item.title === getFallbackTitleFromUrl(item.url));
      if (looksLikeFallback) {
        resolveBookmarkTitle(item.id, item.url);
      }
    });
  });
}
