<script lang="ts">
  import { onMount } from "svelte";
  import { fileToBase64 } from "$lib/util";
  import { pointOfInterest } from "$lib/pointOfInterest.svelte";

  interface Props {
    poiList: pointOfInterest[];
    heroPoi: number;
    primaryPoi: string;
    deleteQuery: boolean;
    onSceduleSave: (index: number) => void;
    onSave: (index: number) => void;
    onDelete: (poi: pointOfInterest) => void;
    onSelect: (poi: pointOfInterest) => void;
    onCreate: () => void;
    showPoiEditor: boolean;
    onUpload: (content: string, name: string, index: number) => void;
    loadingTrail: number;
    onSetPrimaryPoi: (poiId: string) => void;
    creatingPoi: boolean;
    isRally: boolean;
  }

  let {
    poiList = $bindable([] as pointOfInterest[]),
    heroPoi = $bindable(-1),
    primaryPoi = "",
    deleteQuery = $bindable(false),
    onSceduleSave,
    onSave,
    onDelete,
    onSelect,
    onCreate,
    onUpload,
    onSetPrimaryPoi,
    loadingTrail,
    creatingPoi,
    showPoiEditor = $bindable(),
    isRally,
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
  let selectedAnswerOption = $derived.by(() => {
    if (isRally) {
      if (poiList[heroPoi].questionType == "slider") {
      }
    }
    return -1;
  });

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

  const currentImageUrl = $derived(poiList[heroPoi]?.imageUrl ?? "");
  const currentImageAlt = $derived(poiList[heroPoi]?.imageAlt ?? "POI Bild");
  let loadedImageUrl = $state<string | null>(null);

  const isImageLoading = $derived.by(() => {
    return !!currentImageUrl && currentImageUrl !== loadedImageUrl;
  });

  let sortedPoiList = $derived.by(() => {
    const items = [...poiList];

    const compareString = (a: string, b: string) =>
      sortAscending ? a.localeCompare(b) : b.localeCompare(a);

    const compareNumber = (a: number, b: number) =>
      sortAscending ? a - b : b - a;

    switch (sortCriteria) {
      case "name":
        return items.sort((a, b) => compareString(a.title, b.title));
      case "author":
        return items.sort((a, b) =>
          compareString(a.author || "", b.author || ""),
        );
      case "created":
        return items.sort((a, b) => compareNumber(a.created, b.created));
      case "edited":
        return items.sort((a, b) => compareNumber(a.edited, b.edited));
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

  function formatDate(timestamp: number) {
    return new Intl.DateTimeFormat("de-DE", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(timestamp));
  }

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
    console.log(remainder);
    return (
      Number(poiList[heroPoi].answerOptions[2]) <
        3 *
          (Number(poiList[heroPoi].answerOptions[1]) -
            Number(poiList[heroPoi].answerOptions[0])) &&
      0 < Number(poiList[heroPoi].answerOptions[2]) &&
      0 == Math.round(remainder * 10000)
    );
  }

  function adjustAnswerForRange() {
    if (
      checkValidStepsize() &&
      0 <
        Number(poiList[heroPoi].answerOptions[1]) -
          Number(poiList[heroPoi].answerOptions[0])
    ) {
      poiList[heroPoi].answer =
        Math.round(
          Number(selectedAnswerOption) -
            Number(poiList[heroPoi].answerOptions[0]),
        ) / Number(poiList[heroPoi].answerOptions[2]);
    }
  }
</script>

{#if showPoiEditor && heroPoi >= 0 && poiList[heroPoi]}
  <div class="poi-view-toggle">
    <button
      type="button"
      class="button secondary"
      onpointerdown={() => (showPoiEditor = false)}
      >Sehenswürdigkeiten Liste Anzeigen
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
  {#if isRally}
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
      <option value="slider">Slider</option></select
    >
    {#if poiList[heroPoi].questionType == "radio"}
      <label for="poiQuestionText"
        >Frage:
        <input type="text" bind:value={poiList[heroPoi].questionText} /></label
      >
      <label for="poiQuestionOptions"
        ><button
          onpointerdown={() => {
            poiList[heroPoi].answerOptions.push(newAnswerOption);
            newAnswerOption = "";
            onSceduleSave(heroPoi);
          }}>Antwortoption hinzufügen</button
        >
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
        /></label
      >
      {#each poiList[heroPoi].answerOptions as option, index}
        <input
          type="radio"
          name="answerOption"
          bind:group={selectedAnswerOption}
          value={index}
        />
        <input
          type="text"
          bind:value={poiList[heroPoi].answerOptions[index]}
          onchange={() => onSceduleSave(heroPoi)}
        />
      {/each}
      <button
        onpointerdown={() => {
          if (poiList[heroPoi].answerOptions.length > 0) {
            poiList[heroPoi].answerOptions.splice(selectedAnswerOption, 1);
            selectedAnswerOption = 0;
            onSceduleSave(heroPoi);
          }
        }}>Ausgewählte Antwortoption entfernen</button
      >
      <button
        onpointerdown={() => {
          poiList[heroPoi].answer = selectedAnswerOption;
        }}>Ausgewählte Antwort als Korrekt markieren</button
      >
    {:else if poiList[heroPoi].questionType == "select"}
      <label for="poiQuestionText"
        >Frage:
        <input type="text" bind:value={poiList[heroPoi].questionText} /></label
      >
      <label for="poiQuestionOptions"
        ><button
          onpointerdown={() => {
            poiList[heroPoi].answerOptions.push(newAnswerOption);
            newAnswerOption = "";
            onSceduleSave(heroPoi);
          }}>Antwortoption hinzufügen</button
        >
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
        /></label
      >
      <select bind:value={selectedAnswerOption}>
        {#each poiList[heroPoi].answerOptions as text, index}
          <option>
            <input
              type="text"
              bind:value={poiList[heroPoi].answerOptions[index]}
              onchange={() => onSceduleSave(heroPoi)}
            />{text}</option
          >
        {/each}
      </select>

      <button
        onpointerdown={() => {
          if (poiList[heroPoi].answerOptions.length > 0) {
            poiList[heroPoi].answerOptions.splice(selectedAnswerOption, 1);
            selectedAnswerOption = 0;
            onSceduleSave(heroPoi);
          }
        }}>Ausgewählte Antwortoption entfernen</button
      >
      <button
        onpointerdown={() => {
          poiList[heroPoi].answer = selectedAnswerOption;
        }}>Ausgewählte Antwort als Korrekt markieren</button
      >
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
        /></label
      >
      <label
        >{Number(poiList[heroPoi].answerOptions[1]) >
        Number(poiList[heroPoi].answerOptions[0])
          ? "Maximum"
          : "Maximum größer als Minimum wählen"}
        <input
          type="number"
          step={Number(poiList[heroPoi].answerOptions[2])}
          bind:value={poiList[heroPoi].answerOptions[1]}
        /></label
      >
      <label
        >{checkValidStepsize()
          ? "Schrittgröße"
          : "Valide Schrittgöße wählen"}<input
          type="number"
          bind:value={poiList[heroPoi].answerOptions[2]}
        /></label
      >
      {#if Number(poiList[heroPoi].answerOptions[0]) < Number(poiList[heroPoi].answerOptions[1]) && checkValidStepsize()}
        <label
          >Antwort:{poiList[heroPoi].answer}
          <input
            type="range"
            min={Number(poiList[heroPoi].answerOptions[0])}
            max={Number(poiList[heroPoi].answerOptions[1])}
            step={Number(poiList[heroPoi].answerOptions[2])}
            bind:value={poiList[heroPoi].answer}
          /></label
        >{/if}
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
    <button
      type="button"
      class="button primary"
      onpointerdown={() => onSave(heroPoi)}
    >
      Speichern
    </button>
  </div>
  {#if deleteQuery}
    <p>Wirklich Löschen?</p>
    <button
      type="button"
      class="button danger"
      onpointerdown={() => {
        onDelete(poiList[heroPoi]);
        deleteQuery = false;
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
      Sehenswürdigkeit löschen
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
              <th onpointerdown={() => sortBy("name")}
                >Titel {sortIndicator("name")}</th
              >
              <th onpointerdown={() => sortBy("author")}
                >Autor {sortIndicator("author")}</th
              >
              <th onpointerdown={() => sortBy("created")}
                >Erstellt {sortIndicator("created")}</th
              >
              <th onpointerdown={() => sortBy("edited")}
                >Geändert {sortIndicator("edited")}</th
              >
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
                <td>{formatDate(poi.created)}</td>
                <td>{formatDate(poi.edited)}</td>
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
  >{creatingPoi ? "Abbrechen(rechtclick)" : "Neue Sehenswürdigkeit"}</button
>

<style>
  .poi-view-toggle {
    margin-bottom: 12px;
  }

  .poi-view-toggle > button,
  .button.primary,
  .button.secondary,
  .button.danger,
  input,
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
