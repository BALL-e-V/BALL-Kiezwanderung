<script lang="ts">
  import { onMount } from "svelte";
  import { fileToBase64 } from "$lib/util";
  import { pointOfInterest } from "$lib/pointOfInterest.svelte";

  interface Props {
    poiList: pointOfInterest[];
    foreignPoi: pointOfInterest[];
    heroPoi: number;
    primaryPoi: string;
    deleteQuery: boolean;
    onSceduleSave: (index: number) => void;
    onSave: (index: number) => void;
    onRemoveRelation: () => Promise<boolean | undefined>;
    onDelete: (heroPoi: number) => void;
    onSelect: (poi: pointOfInterest) => void;
    onCreate: () => void;
    showPoiEditor: boolean;
    onUpload: (content: string, name: string, index: number) => void;
    loadingTrail: number;
    onSetPrimaryPoi: (poiId: string) => void;
    creatingPoi: boolean;
    isRally: boolean;
    trailId: string;
    foreignPoiMode: boolean;
    foreignModeSwap: () => void;
    foreignPoiAreaSelect: () => void;
    poiNearTrail: () => void;
    loadOrphanedPoi: () => void;
    keepForeignPoi: boolean;
    addPoiToTrail: () => void;
    disableSave: boolean;
  }

  let {
    poiList = $bindable([] as pointOfInterest[]),
    foreignPoi = $bindable([] as pointOfInterest[]),
    heroPoi = $bindable(-1),
    primaryPoi = "",
    deleteQuery = $bindable(false),
    onSceduleSave,
    onSave,
    onRemoveRelation,
    onDelete,
    onSelect,
    onCreate,
    onUpload,
    onSetPrimaryPoi,
    loadingTrail,
    creatingPoi,
    showPoiEditor = $bindable(),
    isRally,
    trailId,
    foreignPoiMode = $bindable(),
    foreignModeSwap,
    foreignPoiAreaSelect,
    poiNearTrail,
    loadOrphanedPoi,
    keepForeignPoi = $bindable(false),
    addPoiToTrail,
    disableSave,
  }: Props = $props();

  type SortCriteria =
    | "trailPosition"
    | "name"
    | "author"
    | "created"
    | "edited";

  let sortCriteria = $state("trailPosition" as SortCriteria);
  let sortAscending = $state(true);
  let hasCamera = $state(true);
  let cameraInput = $state<HTMLInputElement | null>(null);
  let newAnswerOption = $state<string>("");
  let selectedAnswerOption = $state<number>(0);

  onMount(() => {
    if (
      typeof navigator !== "undefined" &&
      navigator.mediaDevices?.enumerateDevices
    ) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          const videoDevices = devices.filter((d) => d.kind === "videoinput");
          hasCamera = videoDevices.length > 0 || "ontouchstart" in window;
        })
        .catch(() => {
          hasCamera = typeof window !== "undefined" && "ontouchstart" in window;
        });
    } else {
      hasCamera = typeof window !== "undefined" && "ontouchstart" in window;
    }
  });

  const currentImageUrl = $derived(
    foreignPoiMode
      ? foreignPoi[heroPoi]?.imageUrl
      : (poiList[heroPoi]?.imageUrl ?? ""),
  );
  const currentImageAlt = $derived(
    foreignPoiMode
      ? foreignPoi[heroPoi]?.imageAlt
      : (poiList[heroPoi]?.imageAlt ?? ""),
  );
  let loadedImageUrl = $state<string | null>(null);

  const isImageLoading = $derived.by(() => {
    return !!currentImageUrl && currentImageUrl !== loadedImageUrl;
  });

  let sortedPoiList = $derived.by(() => {
    const items = foreignPoiMode ? [...foreignPoi] : [...poiList];

    const compareString = (a: string, b: string) =>
      sortAscending ? a.localeCompare(b) : b.localeCompare(a);

    const compareDate = (a: Date, b: Date) =>
      sortAscending ? a.getTime() - b.getTime() : b.getTime() - a.getTime();

    switch (sortCriteria) {
      case "name":
        return items.sort((a, b) => compareString(a.title, b.title));
      case "author":
        return items.sort((a, b) =>
          compareString(a.author || "", b.author || ""),
        );
      case "created":
        return items.sort((a, b) => compareDate(a.created, b.created));
      case "edited":
        return items.sort((a, b) => compareDate(a.edited, b.edited));
      default: {
        return items.sort((a, b) => {
          const aPos = (
            a as pointOfInterest & { trailPosition: [number, number] }
          ).trailPosition;
          const bPos = (
            b as pointOfInterest & { trailPosition: [number, number] }
          ).trailPosition;
          if (!aPos || !bPos) {
            return 0;
          }
          const compare = aPos[0] - bPos[0] || aPos[1] - bPos[1];
          return sortAscending ? compare : -compare;
        });
      }
    }
  });

  function sortBy(column: SortCriteria) {
    if (sortCriteria === column) {
      sortAscending = !sortAscending;
    } else {
      sortCriteria = column;
    }
  }

  function sortIndicator(column: SortCriteria) {
    if (sortCriteria !== column) return "";
    return sortAscending ? "▴" : "▾";
  }

  async function handleImageUpload(event: Event) {
    if (heroPoi < 0 || !fileToBase64) return;
    const target = event.currentTarget as HTMLInputElement;
    const file = target.files?.[0];
    const name = file?.name;
    if (file && name) {
      const content = await fileToBase64(file);
      onUpload(content, name, heroPoi);
    }
  }

  function checkValidStepsize() {
    const stepcount =
      (Number(poiList[heroPoi].answerOptions[1]) -
        Number(poiList[heroPoi].answerOptions[0])) /
      Number(poiList[heroPoi].answerOptions[2]);
    const remainder = stepcount - Math.round(stepcount);
    return (
      Number(poiList[heroPoi].answerOptions[2]) <
        3 *
          (Number(poiList[heroPoi].answerOptions[1]) -
            Number(poiList[heroPoi].answerOptions[0])) &&
      0 < Number(poiList[heroPoi].answerOptions[2]) &&
      0 == Math.round(remainder * 10000)
    );
  }
</script>

<div class="poi-editor-panel">
  <button
    type="button"
    class="button secondary mode-toggle"
    onpointerdown={() => {
      foreignModeSwap();
    }}
  >
    {foreignPoiMode
      ? "Zu Weg eigenen Sehenswürdikeiten Wechseln"
      : "Zu fremden Sehenswürdgkeiten wechseln"}
  </button>

  {#if foreignPoiMode && showPoiEditor && heroPoi >= 0 && foreignPoi[heroPoi]}
    <div class="poi-view-toggle">
      <button
        type="button"
        class="button secondary"
        onpointerdown={() => (showPoiEditor = false)}
      >
        Sehenswürdigkeiten Liste Anzeigen
      </button>
    </div>
    <div>
      <label for="poiCaption">Titel:</label>
      <input
        id="poiCaption"
        class="block"
        type="text"
        bind:value={foreignPoi[heroPoi].title}
        onchange={() => onSceduleSave(heroPoi)}
      />
    </div>
    <div>
      <label for="poiDescription">Beschreibung:</label>
      <textarea
        id="poiDescription"
        class="block"
        bind:value={foreignPoi[heroPoi].description}
        onchange={() => onSceduleSave(heroPoi)}></textarea>
    </div>
    <label for="poiImage">Bild hinzufügen:</label>
    {#if hasCamera}
      <button
        type="button"
        class="button secondary camera-action-btn"
        disabled={foreignPoi[heroPoi].id == ""}
        onpointerdown={() => cameraInput?.click()}
      >
        📷 Foto aufnehmen (Kamera)
      </button>
      <input
        bind:this={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        class="hidden-file-input"
        disabled={foreignPoi[heroPoi].id == ""}
        onchange={handleImageUpload}
      />
    {/if}
    <input
      id="poiImage"
      class="block file-input-block"
      type="file"
      accept="image/*"
      disabled={foreignPoi[heroPoi].id == ""}
      onchange={handleImageUpload}
    />
    <input
      id="imageAlt"
      class="block"
      type="text"
      placeholder="Alternativtext für das Bild"
      bind:value={foreignPoi[heroPoi].imageAlt}
      onchange={() => onSceduleSave(heroPoi)}
    />
    {#if currentImageUrl !== ""}
      <div class="poi-image-container">
        {#if isImageLoading}
          <div class="poi-image-loading" aria-live="polite">Bild lädt...</div>
        {/if}
        <img
          class="poi-image"
          class:poi-image--loaded={!isImageLoading}
          src={currentImageUrl}
          alt={currentImageAlt}
          onload={() => (loadedImageUrl = currentImageUrl)}
          onerror={() => (loadedImageUrl = currentImageUrl)}
        />
      </div>
    {/if}
    {#if trailId}
      <button onpointerdown={addPoiToTrail}>
        Sehenswürdigkeit zum Wanderweg hinzufügen
      </button>
    {/if}
  {:else if !foreignPoiMode && showPoiEditor && heroPoi >= 0 && poiList[heroPoi]}
    <div class="poi-view-toggle">
      <button
        type="button"
        class="button secondary"
        onpointerdown={() => (showPoiEditor = false)}
      >
        Sehenswürdigkeiten Liste Anzeigen
      </button>
    </div>
    <div>
      <label for="poiCaption">Titel:</label>
      <input
        id="poiCaption"
        class="block"
        type="text"
        bind:value={poiList[heroPoi].title}
        onchange={() => onSceduleSave(heroPoi)}
      />
    </div>
    <div>
      <label for="poiDescription">Beschreibung:</label>
      <textarea
        id="poiDescription"
        class="block"
        bind:value={poiList[heroPoi].description}
        onchange={() => onSceduleSave(heroPoi)}></textarea>
    </div>
    {#if isRally && !foreignPoiMode && trailId}
      <label for="poiQuestionType">Fragetyp:</label>
      <select
        id="poiQuestionType"
        bind:value={poiList[heroPoi].questionType}
        onchange={() => {
          if (poiList[heroPoi].questionType == "slider") {
            poiList[heroPoi].answerOptions = ["", "", ""];
          }
          onSceduleSave(heroPoi);
        }}
      >
        <option value="radio">Multiple Choice</option>
        <option value="select">Dropdown Auswahl</option>
        <option value="slider">Slider</option>
      </select>
      <label for="poiQuestionText">
        Frage:
        <textarea
          bind:value={poiList[heroPoi].questionText}
          onchange={() => onSceduleSave(heroPoi)}></textarea>
      </label>
      {#if poiList[heroPoi].questionType == "radio"}
        <label for="poiQuestionOptions">
          <input
            type="text"
            bind:value={newAnswerOption}
            onkeypress={(e) => {
              if (e.key === "Enter" && newAnswerOption.trim() !== "") {
                poiList[heroPoi].answerOptions.push(newAnswerOption);
                newAnswerOption = "";
                onSceduleSave(heroPoi);
              }
            }}
          />
          <button
            onpointerdown={() => {
              poiList[heroPoi].answerOptions.push(newAnswerOption);
              newAnswerOption = "";
              onSceduleSave(heroPoi);
            }}
          >
            Antwortoption hinzufügen
          </button>
        </label>
        {#each poiList[heroPoi].answerOptions as option, index}
          <div
            class="answer-option"
            class:correct-answer={Number(poiList[heroPoi].answer) === index}
          >
            <input
              type="radio"
              name="answerOption"
              aria-label={`Antwortoption ${index + 1} als richtige Antwort auswählen`}
              bind:group={selectedAnswerOption}
              value={index}
            />
            <input
              type="text"
              bind:value={poiList[heroPoi].answerOptions[index]}
              onchange={() => onSceduleSave(heroPoi)}
            />
          </div>
        {/each}
        <button
          onpointerdown={() => {
            if (poiList[heroPoi].answerOptions.length > 0) {
              poiList[heroPoi].answerOptions.splice(selectedAnswerOption, 1);
              selectedAnswerOption = 0;
              onSceduleSave(heroPoi);
            }
          }}
        >
          Ausgewählte Antwortoption entfernen
        </button>
        <button
          onpointerdown={() => {
            poiList[heroPoi].answer = selectedAnswerOption;
            onSceduleSave(heroPoi);
          }}
        >
          Ausgewählte Antwort als Korrekt markieren
        </button>
      {:else if poiList[heroPoi].questionType == "select"}
        <label for="poiQuestionOptions">
          <input
            type="text"
            bind:value={newAnswerOption}
            onkeypress={(e) => {
              if (e.key === "Enter" && newAnswerOption.trim() !== "") {
                poiList[heroPoi].answerOptions.push(newAnswerOption);
                newAnswerOption = "";
                onSceduleSave(heroPoi);
              }
            }}
          />
        </label>
        <button
          onpointerdown={() => {
            poiList[heroPoi].answerOptions.push(newAnswerOption);
            newAnswerOption = "";
            onSceduleSave(heroPoi);
          }}
        >
          Antwortoption hinzufügen
        </button>

        <select class="answer-options-select" bind:value={selectedAnswerOption}>
          {#each poiList[heroPoi].answerOptions as text, index}
            <option
              value={index}
              class:correct-answer={Number(poiList[heroPoi].answer) === index}
            >
              {text}
            </option>
          {/each}
        </select>

        <button
          onpointerdown={() => {
            if (poiList[heroPoi].answerOptions.length > 0) {
              poiList[heroPoi].answerOptions.splice(selectedAnswerOption, 1);
              selectedAnswerOption = 0;
              onSceduleSave(heroPoi);
            }
          }}
        >
          Ausgewählte Antwortoption entfernen
        </button>
        <button
          onpointerdown={() => {
            poiList[heroPoi].answer = selectedAnswerOption;
            onSceduleSave(heroPoi);
          }}
        >
          Ausgewählte Antwort als Korrekt markieren
        </button>
      {:else if poiList[heroPoi].questionType == "slider"}
        <label>
          {Number(poiList[heroPoi].answerOptions[0]) <
          Number(poiList[heroPoi].answerOptions[1])
            ? "Minimum"
            : "Minimum kleiner als Maximum wählen"}
          <input
            type="number"
            step={Number(poiList[heroPoi].answerOptions[2])}
            bind:value={poiList[heroPoi].answerOptions[0]}
            onchange={() => onSceduleSave(heroPoi)}
          />
        </label>
        <label>
          {Number(poiList[heroPoi].answerOptions[1]) >
          Number(poiList[heroPoi].answerOptions[0])
            ? "Maximum"
            : "Maximum größer als Minimum wählen"}
          <input
            type="number"
            step={Number(poiList[heroPoi].answerOptions[2])}
            bind:value={poiList[heroPoi].answerOptions[1]}
            onchange={() => onSceduleSave(heroPoi)}
          />
        </label>
        <label>
          {checkValidStepsize() ? "Schrittgröße" : "Valide Schrittgöße wählen"}
          <input
            type="number"
            bind:value={poiList[heroPoi].answerOptions[2]}
            onchange={() => onSceduleSave(heroPoi)}
          />
        </label>
        {#if Number(poiList[heroPoi].answerOptions[0]) < Number(poiList[heroPoi].answerOptions[1]) && checkValidStepsize()}
          <label>
            Antwort:{poiList[heroPoi].answer}
            <input
              type="range"
              min={Number(poiList[heroPoi].answerOptions[0])}
              max={Number(poiList[heroPoi].answerOptions[1])}
              step={Number(poiList[heroPoi].answerOptions[2])}
              onchange={() => onSceduleSave(heroPoi)}
              bind:value={poiList[heroPoi].answer}
            />
          </label>{/if}
      {/if}
    {/if}
    <div>
      <label for="poiImage">Bild hinzufügen:</label>
      {#if hasCamera}
        <button
          type="button"
          class="button secondary camera-action-btn"
          disabled={poiList[heroPoi].id == ""}
          onpointerdown={() => cameraInput?.click()}
        >
          📷 Foto aufnehmen (Kamera)
        </button>
        <input
          bind:this={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          class="hidden-file-input"
          disabled={poiList[heroPoi].id == ""}
          onchange={handleImageUpload}
        />
      {/if}
      <input
        id="poiImage"
        class="block file-input-block"
        type="file"
        accept="image/*"
        disabled={poiList[heroPoi].id == ""}
        onchange={handleImageUpload}
      />
      <input
        id="imageAlt"
        class="block"
        type="text"
        placeholder="Alternativtext für das Bild"
        bind:value={poiList[heroPoi].imageAlt}
        onchange={() => onSceduleSave(heroPoi)}
      />
      {#if currentImageUrl !== ""}
        <div class="poi-image-container">
          {#if isImageLoading}
            <div class="poi-image-loading" aria-live="polite">Bild lädt...</div>
          {/if}
          <img
            class="poi-image"
            class:poi-image--loaded={!isImageLoading}
            src={currentImageUrl}
            alt={currentImageAlt}
            onload={() => (loadedImageUrl = currentImageUrl)}
            onerror={() => (loadedImageUrl = currentImageUrl)}
          />
        </div>
      {/if}
      <button
        type="button"
        class="button primary-action"
        disabled={(heroPoi >= 0 && poiList[heroPoi]?.id === primaryPoi) ||
          loadingTrail > 0}
        onpointerdown={() => onSetPrimaryPoi(poiList[heroPoi].id)}
      >
        {heroPoi >= 0 && poiList[heroPoi]?.id === primaryPoi
          ? "Titelbild"
          : "Als Titelbild setzen"}
      </button>
    </div>
  {/if}
  {#if foreignPoiMode}
    <label class="checkbox-field">
      <input type="checkbox" bind:checked={keepForeignPoi} />Neue
      Sehenswürdikeiten zusätzlich laden
    </label>
    {#if trailId}
      <button
        type="button"
        class="button secondary"
        onpointerdown={poiNearTrail}
      >
        Sehenswürdigkeiten in der Nähe des Wanderwegs Imortieren
      </button>
    {/if}
    <button
      type="button"
      class="button secondary"
      onpointerdown={foreignPoiAreaSelect}
    >
      Berich zum Importieren von Sehenswürdigkeiten auswählen
    </button>
    <button
      type="button"
      class="button secondary"
      onpointerdown={loadOrphanedPoi}
    >
      Verwaiste Sehenswürdikeiten laden.
    </button>
  {/if}

  {#if showPoiEditor && heroPoi >= 0 && (poiList[heroPoi] || foreignPoi[heroPoi])}
    <button
      type="button"
      class="button primary"
      onpointerdown={() => onSave(heroPoi)}
      disabled={disableSave}
    >
      Speichern
    </button>
    {#if deleteQuery}
      {#if foreignPoiMode}
        <p>
          {"Sehenswürdikeit ist mit " +
            foreignPoi[heroPoi].trailConnections.length +
            " Wanderwegen verbunden"}
        </p>
        <ul>
          {#each foreignPoi[heroPoi].trailConnections as trail}
            <p>{trail.title}</p>
          {/each}
        </ul>
        <p>Wirklich Löschen?</p>
      {:else}
        <p>Sehenswürdikeit von Wanderweeg entfernen?</p>
      {/if}
      <button
        type="button"
        class="button danger"
        onpointerdown={() => {
          if (foreignPoiMode) {
            onDelete(heroPoi);
            deleteQuery = false;
          } else if (trailId == "") {
            console.log("trailID should only be empty in foreignPoiMode");
          } else {
            onRemoveRelation();

            deleteQuery = false;
          }
        }}
      >
        Löschen
      </button>
      <button
        type="button"
        class="button secondary"
        onpointerdown={() => (deleteQuery = false)}
      >
        Abbrechen
      </button>
    {:else}
      <button
        type="button"
        class="button secondary"
        onpointerdown={() => (deleteQuery = true)}
      >
        {foreignPoiMode
          ? "Sehenswürdigkeit Löschen?"
          : "Sehenswürdigkeit aus Wanderweg entfernen"}
      </button>
    {/if}
  {:else}
    <div class="poi-list-panel">
      <div class="poi-list-header">
        <div class="sort-pill-group">
          <button
            type="button"
            class="button secondary sort-pill"
            onpointerdown={() => sortBy("trailPosition")}
          >
            Der Reihenfolge nach sortieren {sortIndicator("trailPosition")}
          </button>
        </div>
      </div>

      <div class="poi-scroll">
        {#if sortedPoiList.length === 0}
          <p class="empty-state">Noch keine Sehenswürdigkeiten</p>
        {:else}
          <table class="poi-table">
            <thead>
              <tr>
                <th onpointerdown={() => sortBy("name")}>
                  Titel {sortIndicator("name")}
                </th>
                <th onpointerdown={() => sortBy("author")}>
                  Autor {sortIndicator("author")}
                </th>
                <th onpointerdown={() => sortBy("created")}>
                  Erstellt {sortIndicator("created")}
                </th>
                <th onpointerdown={() => sortBy("edited")}>
                  Geändert {sortIndicator("edited")}
                </th>
              </tr>
            </thead>
            <tbody>
              {#each sortedPoiList as poi}
                <tr
                  class="poi-row"
                  onpointerdown={() => {
                    onSelect(poi);
                    showPoiEditor = true;
                  }}
                >
                  <td>{poi.title || "Unbenannter POI"}</td>
                  <td>{poi.author || "—"}</td>
                  <td>{poi.created.toLocaleString()}</td>
                  <td>{poi.edited.toLocaleString()}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
      </div>
    </div>
  {/if}
  <button
    type="button"
    onpointerdown={() => {
      onCreate();
    }}
    class="button primary"
  >
    {creatingPoi ? "Abbrechen(rechtclick)" : "Neue Sehenswürdigkeit"}
  </button>
</div>

<style>
  .poi-editor-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 100%;
    min-width: 0;
  }

  .poi-editor-panel > div,
  .poi-editor-panel > label:not(.checkbox-field) {
    min-width: 0;
  }

  .poi-editor-panel label:not(.checkbox-field) {
    display: flex;
    flex-direction: column;
    gap: 6px;
    color: var(--accent-900);
    font-weight: 600;
  }

  .poi-editor-panel input:not([type="checkbox"]):not([type="radio"]),
  .poi-editor-panel textarea,
  .poi-editor-panel select {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }

  .poi-editor-panel input[type="checkbox"],
  .poi-editor-panel input[type="radio"] {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    accent-color: var(--accent-600);
  }

  .answer-option {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 6px;
    border: 1px solid var(--accent-border);
    border-radius: 8px;
    background: var(--accent-surface);
  }

  .answer-option.correct-answer {
    border-color: var(--success);
    background: rgba(42, 127, 76, 0.12);
  }

  .answer-options-select option:hover:not(.correct-answer) {
    background: var(--accent-100);
    color: var(--accent-900);
  }

  .answer-options-select option.correct-answer,
  .answer-options-select option.correct-answer:hover,
  .answer-options-select option.correct-answer:focus {
    background: #dff3e7 !important;
    color: #155e32 !important;
    font-weight: 700;
  }

  .answer-option input[type="text"] {
    flex: 1;
  }

  .poi-editor-panel .checkbox-field {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    padding: 10px;
    border: 1px solid var(--accent-border);
    border-radius: 8px;
    background: var(--accent-muted);
    color: var(--accent-900);
    font-weight: 600;
    line-height: 1.4;
    cursor: pointer;
  }

  .poi-editor-panel .checkbox-field input {
    margin-top: 1px;
  }

  .poi-editor-panel .checkbox-field:focus-within {
    border-color: var(--accent-400);
    outline: 2px solid var(--accent-400);
    outline-offset: 1px;
  }

  .poi-editor-panel button {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .poi-editor-panel button:not(.button) {
    border: 1px solid var(--accent-border);
    border-radius: 12px;
    padding: 10px 14px;
    background: var(--accent-surface);
    color: var(--accent-900);
    font-weight: 700;
    text-align: center;
    cursor: pointer;
  }

  .mode-toggle {
    text-align: center;
  }

  .poi-view-toggle {
    margin-bottom: 12px;
  }

  .poi-view-toggle > button,
  .button.primary,
  .button.secondary,
  .button.danger,
  input:not([type="checkbox"]):not([type="radio"]),
  textarea,
  .sort-pill,
  .poi-row {
    width: 100%;
    box-sizing: border-box;
  }

  .poi-list-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .poi-list-header {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }

  .poi-scroll {
    max-height: 240px;
    overflow: auto;
    padding: 8px;
    border: 1px solid var(--accent-border);
    border-radius: 12px;
    background: var(--accent-surface-alt);
  }

  .poi-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    min-width: 100%;
  }

  .poi-table th,
  .poi-table td {
    padding: 8px 10px;
    text-align: left;
    border-bottom: 1px solid var(--accent-border);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .poi-table th {
    font-weight: 600;
    position: sticky;
    top: 0;
    background: var(--accent-surface);
    cursor: pointer;
  }

  .poi-table tr:hover {
    background: rgba(0, 0, 0, 0.04);
  }

  .poi-row {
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

  .button.danger {
    background: var(--danger);
    color: white;
  }

  .button.primary-action {
    margin: 10px 0 12px;
    font-weight: 700;
    border: 1px solid var(--accent-600);
    background: var(--accent-600);
    color: white;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
    width: 100%;
  }

  .button.primary-action:disabled {
    background: lightgreen;
    color: var(--accent-600);
    cursor: not-allowed;
    box-shadow: none;
  }

  .poi-image-container {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 120px;
    margin-top: 10px;
    border: 1px solid var(--accent-border);
    border-radius: 12px;
    overflow: hidden;
    background: rgba(0, 0, 0, 0.04);
  }

  .poi-image-loading {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.8rem;
    font-weight: 600;
    color: #fff;
    background: rgba(13, 18, 24, 0.45);
    z-index: 1;
  }

  .poi-image {
    display: block;
    max-width: 100%;
    opacity: 0;
    transition: opacity 0.2s ease;
  }

  .poi-image--loaded {
    opacity: 1;
  }

  .camera-action-btn {
    margin-bottom: 8px;
    background: var(--accent-surface-alt, #f5f7ff);
    border-color: var(--accent-400, #818cf8);
    color: var(--accent-900, #312e81);
  }

  .hidden-file-input {
    display: none;
  }
</style>
