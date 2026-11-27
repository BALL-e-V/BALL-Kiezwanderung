<script lang="ts">
  type TrailListItem = {
    id: string;
    title: string;
    author: string;
    created: string;
    updated?: string;
    published: boolean;
    publishedRalley: boolean;
    isRalley: boolean;
  };

  type PublicationFilter = "all" | "published" | "unpublished";

  interface Props {
    trails: TrailListItem[];
    onSelect: (trail: TrailListItem) => void;
    onClose: () => void;
  }

  let { trails = [], onSelect, onClose }: Props = $props();

  let searchFilter = $state("");
  let filterField = $state("title" as "title" | "author" | "date");
  let sortCriteria = $state(
    "title" as "title" | "author" | "created" | "updated",
  );
  let sortAscending = $state(true);
  let publishedFilter = $state<PublicationFilter>("all");
  let publishedRallyFilter = $state<PublicationFilter>("all");
  let rallyFilter = $state("all" as "all" | "rally" | "trail");

  function formatDate(value: unknown) {
    if (!value) {
      return "-";
    }
    const date = new Date(value as string | number | Date);
    if (Number.isNaN(date.getTime())) {
      return "-";
    }
    return date.toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
    });
  }

  let filteredTrails = $derived.by(() => {
    const search = searchFilter.trim();
    const regex = search ? new RegExp(search, "i") : null;

    const items = [...trails].filter((trail) => {
      if (publishedFilter === "published" && !trail.published) return false;
      if (publishedFilter === "unpublished" && trail.published) return false;
      if (publishedRallyFilter === "published" && !trail.publishedRalley)
        return false;
      if (publishedRallyFilter === "unpublished" && trail.publishedRalley)
        return false;
      if (rallyFilter === "rally" && !trail.isRalley) return false;
      if (rallyFilter === "trail" && trail.isRalley) return false;
      if (!regex) return true;
      if (filterField === "title") {
        return regex.test(trail.title);
      }
      if (filterField === "author") {
        return regex.test(trail.author);
      }
      return (
        regex.test(formatDate(trail.created)) ||
        regex.test(formatDate(trail.updated))
      );
    });

    return items.sort((a, b) => {
      const direction = sortAscending ? 1 : -1;
      if (sortCriteria === "title") {
        return a.title.localeCompare(b.title) * direction;
      }
      if (sortCriteria === "author") {
        return a.author.localeCompare(b.author) * direction;
      }

      const aDate = new Date(
        sortCriteria === "created" ? a.created : (a.updated ?? a.created),
      ).getTime();
      const bDate = new Date(
        sortCriteria === "created" ? b.created : (b.updated ?? b.created),
      ).getTime();
      return (aDate - bDate) * direction;
    });
  });

  function sortBy(column: "title" | "author" | "created" | "updated") {
    if (sortCriteria === column) {
      sortAscending = !sortAscending;
    } else {
      sortCriteria = column;
      sortAscending = true;
    }
  }

  function sortIndicator(column: "title" | "author" | "created" | "updated") {
    if (sortCriteria !== column) return "";
    return sortAscending ? "▴" : "▾";
  }
</script>

<div class="trail-list-panel">
  <div class="trail-list-control">
    <input
      type="search"
      class="block search-input"
      placeholder={filterField === "title"
        ? "Regex für Titel"
        : filterField === "author"
          ? "Regex für Autor"
          : "Regex für Erstellungs- oder Aktualisierungsdatum"}
      bind:value={searchFilter}
    />
    <div class="sort-pill-group">
      <button
        type="button"
        class="button secondary sort-pill"
        class:selected={filterField === "title"}
        onpointerdown={() => (filterField = "title")}
      >
        Titel
      </button>
      <button
        type="button"
        class="button secondary sort-pill"
        class:selected={filterField === "author"}
        onpointerdown={() => (filterField = "author")}
      >
        Autor
      </button>
      <button
        type="button"
        class="button secondary sort-pill"
        class:selected={filterField === "date"}
        onpointerdown={() => (filterField = "date")}
      >
        Datum
      </button>
    </div>
    <div
      class="status-filter"
      role="group"
      aria-label="Veröffentlichungsstatus"
    >
      <span class="status-filter-label">Wanderweg</span>
      <div class="published-switch">
        <button
          type="button"
          class:active={publishedFilter === "all"}
          aria-pressed={publishedFilter === "all"}
          onpointerdown={() => (publishedFilter = "all")}
        >
          Alle
        </button>
        <button
          type="button"
          class:active={publishedFilter === "published"}
          aria-pressed={publishedFilter === "published"}
          onpointerdown={() => (publishedFilter = "published")}
        >
          Veröffentlicht
        </button>
        <button
          type="button"
          class:active={publishedFilter === "unpublished"}
          aria-pressed={publishedFilter === "unpublished"}
          onpointerdown={() => (publishedFilter = "unpublished")}
        >
          Unveröffentlicht
        </button>
      </div>
    </div>
    <div
      class="status-filter"
      role="group"
      aria-label="Rally-Veröffentlichungsstatus"
    >
      <span class="status-filter-label">Rally</span>
      <div class="published-switch">
        <button
          type="button"
          class:active={publishedRallyFilter === "all"}
          aria-pressed={publishedRallyFilter === "all"}
          onpointerdown={() => (publishedRallyFilter = "all")}
        >
          Alle
        </button>
        <button
          type="button"
          class:active={publishedRallyFilter === "published"}
          aria-pressed={publishedRallyFilter === "published"}
          onpointerdown={() => (publishedRallyFilter = "published")}
        >
          Veröffentlicht
        </button>
        <button
          type="button"
          class:active={publishedRallyFilter === "unpublished"}
          aria-pressed={publishedRallyFilter === "unpublished"}
          onpointerdown={() => (publishedRallyFilter = "unpublished")}
        >
          Unveröffentlicht
        </button>
      </div>
    </div>
    <div class="status-filter" role="group" aria-label="Rally-Status">
      <span class="status-filter-label">Rally</span>
      <div class="published-switch">
        <button
          type="button"
          class:active={rallyFilter === "all"}
          aria-pressed={rallyFilter === "all"}
          onpointerdown={() => (rallyFilter = "all")}
        >
          Alle
        </button>
        <button
          type="button"
          class:active={rallyFilter === "rally"}
          aria-pressed={rallyFilter === "rally"}
          onpointerdown={() => (rallyFilter = "rally")}
        >
          Rally
        </button>
        <button
          type="button"
          class:active={rallyFilter === "trail"}
          aria-pressed={rallyFilter === "trail"}
          onpointerdown={() => (rallyFilter = "trail")}
        >
          Wanderwege
        </button>
      </div>
    </div>
  </div>

  <div class="table-wrapper">
    <table class="trail-table">
      <thead>
        <tr>
          <th onpointerdown={() => sortBy("title")}
            >Titel {sortIndicator("title")}</th
          >
          <th onpointerdown={() => sortBy("author")}
            >Autor {sortIndicator("author")}</th
          >
          <th onpointerdown={() => sortBy("created")}
            >Erstellt {sortIndicator("created")}</th
          >
          <th onpointerdown={() => sortBy("updated")}
            >Aktualisiert {sortIndicator("updated")}</th
          >
          <th>Rally</th>
          <th>Veröffentlicht</th>
        </tr>
      </thead>
      <tbody>
        {#each filteredTrails as trail}
          <tr
            class="clickable-row"
            onpointerdown={() => {
              onSelect(trail);
            }}
          >
            <td>{trail.title}</td>
            <td>{trail.author}</td>
            <td>{formatDate(trail.created)}</td>
            <td>{formatDate(trail.updated)}</td>
            <td>
              <input
                type="checkbox"
                checked={trail.isRalley}
                aria-label={`${trail.title} ist Rally`}
                tabindex="-1"
                readonly
              />
            </td>
            <td>
              <div class="publication-status">
                <label>
                  <input
                    type="checkbox"
                    checked={trail.published}
                    aria-label={`${trail.title} als Wanderweg veröffentlicht`}
                    tabindex="-1"
                    readonly
                  />
                  Wanderweg
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={trail.publishedRalley}
                    aria-label={`${trail.title} als Rally veröffentlicht`}
                    tabindex="-1"
                    readonly
                  />Rally
                </label>
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if filteredTrails.length === 0}
      <p class="empty-state">Keine Wanderwege gefunden.</p>
    {/if}
  </div>

  <button type="button" onpointerdown={onClose} class="button secondary"
    >abbrechen</button
  >
</div>

<style>
  .trail-list-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .trail-list-control {
    display: grid;
    gap: 10px;
  }

  .search-input {
    width: 100%;
  }

  .sort-pill-group {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .sort-pill {
    flex: 1;
    min-width: 90px;
    white-space: nowrap;
    border-color: transparent;
    transition:
      background 0.2s ease,
      border-color 0.2s ease;
  }

  .sort-pill.selected,
  .sort-pill:focus-visible {
    background: var(--accent-100);
    border-color: var(--accent-400);
    color: var(--accent-900);
  }

  .status-filter {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
    padding: 10px;
    border: 1px solid var(--accent-border);
    border-radius: 8px;
    background: var(--accent-muted);
  }

  .status-filter-label {
    color: var(--accent-900);
    font-weight: 700;
  }

  .published-switch {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .published-switch button {
    flex: 1 1 100px;
    padding: 8px 10px;
    border: 1px solid var(--accent-border);
    border-radius: 8px;
    background: var(--accent-surface);
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
  }

  .published-switch button.active,
  .published-switch button:focus-visible {
    background: var(--accent-100);
    border-color: var(--accent-400);
    color: var(--accent-900);
  }

  .published-switch button:focus-visible {
    outline: 2px solid var(--accent-400);
    outline-offset: 1px;
  }

  .table-wrapper {
    overflow: auto;
    max-height: 260px;
    border: 1px solid var(--accent-border);
    border-radius: 12px;
    background: var(--accent-surface-alt);
  }

  .trail-table {
    width: 100%;
    border-collapse: collapse;
  }

  .trail-table th,
  .trail-table td {
    padding: 10px 8px;
    text-align: left;
    border-bottom: 1px solid var(--accent-border);
  }

  .trail-table th {
    cursor: pointer;
    user-select: none;
    background: var(--accent-surface);
  }

  .publication-status {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .publication-status label {
    display: flex;
    align-items: left;
    justify-content: left;
    gap: 8px;
    white-space: nowrap;
  }

  .clickable-row {
    cursor: pointer;
  }

  .clickable-row:hover {
    background: var(--accent-100);
  }

  .empty-state {
    padding: 20px;
    text-align: center;
    color: var(--accent-muted-text);
  }
</style>
