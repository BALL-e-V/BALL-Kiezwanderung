<script lang="ts">
  import TrailListPanel from "./TrailListPanel.svelte";
  import type { Polyline } from "leaflet";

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

  interface Props {
    loadingTrail: number;
    hasUnsavedChanges: boolean;
    trailTitle: string;
    trailDescription: string;
    published: boolean;
    isRally: boolean;
    isPublishedRally: boolean;
    trailId: string;
    trail: Polyline[];
    makingTrail: boolean;
    deleteQuery: boolean;
    listofTrails: TrailListItem[];
    loadTrailQuery: boolean;
    validationMarkerVisible: boolean;
    validationMarkerMessage: string;
    scheduleTrailSave: () => void;
    goToValidationMarker: () => void;
    trailMakerSwitch: () => void;
    saveTrail: () => void;
    confirmDeleteTrail: () => void;
    newTrail: () => void;
    trailFromDB: (id: string) => void;
    handleRallySwitch: () => void;
  }

  let {
    loadingTrail,
    hasUnsavedChanges,
    trailTitle = $bindable("") as string,
    trailDescription = $bindable("") as string,
    published = $bindable(false) as boolean,
    isRally = $bindable(false) as boolean,
    isPublishedRally = $bindable(false) as boolean,
    trailId,
    trail = [] as Polyline[],
    makingTrail,
    deleteQuery = $bindable(false),
    listofTrails = $bindable([] as TrailListItem[]),
    loadTrailQuery = $bindable(false),
    validationMarkerVisible,
    validationMarkerMessage,
    trailMakerSwitch,
    goToValidationMarker,
    saveTrail,
    confirmDeleteTrail,
    newTrail,
    trailFromDB,
    scheduleTrailSave,
  }: Props = $props();
</script>

{#if validationMarkerVisible}
  <button
    type="button"
    class="button secondary validation-marker-button"
    onclick={goToValidationMarker}
  >
    {validationMarkerMessage}
  </button>
{/if}

{#if !loadTrailQuery}
  <h3>Wanderweg bearbeiten</h3>
  <div class="field-group">
    <div>
      <label for="trailTitle">Name:</label>
      <input
        autocomplete="off"
        id="trailTitle"
        class="block"
        type="text"
        bind:value={trailTitle}
        onchange={scheduleTrailSave}
      />
    </div>
    <div>
      <label for="trailDescription">Beschreibung:</label>
      <textarea
        autocomplete="off"
        id="trailDescription"
        class="block"
        bind:value={trailDescription}
        onchange={scheduleTrailSave}></textarea>
    </div>
    <label class="checkbox-field">
      <input
        type="checkbox"
        bind:checked={published}
        onchange={scheduleTrailSave}
      />
      als Wanderweg publizieren
    </label>
    <label class="checkbox-field">
      <input
        type="checkbox"
        bind:checked={isRally}
        onchange={() => {
          scheduleTrailSave();
          if (!isRally) {
            isPublishedRally = false;
          }
        }}
      />
      Ist Rally
    </label>
    <label class="checkbox-field">
      <input
        type="checkbox"
        disabled={!isRally}
        bind:checked={isPublishedRally}
        onchange={scheduleTrailSave}
      />
      als Rally publizieren
    </label>
  </div>

  <div class="action-group">
    <button
      type="button"
      onpointerdown={trailMakerSwitch}
      disabled={loadingTrail > 0}
      class="button secondary"
    >
      {makingTrail
        ? "Wegaufzeichnung stoppen(Rechtsclick)"
        : trail.length == 0
          ? "Wanderweg aufzeichnen"
          : "Wanderweg fortsetzen"}
    </button>
    <button
      type="button"
      disabled={trail.length == 0 || loadingTrail != 0 || !hasUnsavedChanges}
      onpointerdown={saveTrail}
      class="button primary"
    >
      Speichern
    </button>
  </div>

  <div class="button-row">
    {#if deleteQuery}
      <p>Wirklich Löschen?</p>
      <button
        type="button"
        onpointerdown={() => {
          confirmDeleteTrail();
          deleteQuery = false;
        }}
        class="button danger"
      >
        Löschen
      </button>
      <button
        type="button"
        onpointerdown={() => (deleteQuery = false)}
        class="button secondary"
      >
        Abbrechen
      </button>
    {:else}
      <button
        type="button"
        disabled={trailId == "" || loadingTrail != 0}
        onpointerdown={() => (deleteQuery = true)}
        class="button secondary"
      >
        Wanderweg löschen
      </button>
    {/if}

    <button
      type="button"
      disabled={loadingTrail != 0}
      onpointerdown={() => {
        saveTrail();
        loadTrailQuery = true;
      }}
      class="button secondary"
    >
      Wanderweg laden
    </button>

    <button
      type="button"
      disabled={loadingTrail != 0}
      onpointerdown={() => {
        if (trailId != "" || trail.length > 0 || trailDescription != "") {
          saveTrail();
        }

        newTrail();
      }}
      class="button secondary"
    >
      Neuer Wanderweg
    </button>
  </div>
{:else}
  <TrailListPanel
    trails={listofTrails}
    onSelect={(trail) => trailFromDB(trail.id)}
    onClose={() => (loadTrailQuery = false)}
  />
{/if}

<style>
  input,
  textarea {
    width: 100%;
    box-sizing: border-box;
  }

  .field-group {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .field-group > div {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .checkbox-field {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px;
    border: 1px solid var(--accent-border);
    border-radius: 8px;
    background: var(--accent-muted);
    color: var(--accent-900);
    font-weight: 700;
    cursor: pointer;
  }

  .checkbox-field input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent-600);
  }

  .checkbox-field:focus-within {
    border-color: var(--accent-400);
    outline: 2px solid var(--accent-400);
    outline-offset: 1px;
  }

  .action-group,
  .button-row {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .action-group button,
  .button-row button {
    width: 100%;
  }

  .validation-marker-button {
    width: 100%;
    margin-bottom: 8px;
    font-size: 0.875rem;
    line-height: 1.25rem;
    color: red;
  }

  button:not(.block) {
    min-width: unset;
  }
</style>
