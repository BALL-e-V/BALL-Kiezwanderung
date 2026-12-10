<script lang="ts">
  import type { TrailPoiPopupProps } from "./types";
  import { onMount } from "svelte";

  let {
    title = "",
    description = "",
    imageUrls = [],
    imageAlts = [],
    length = 0,
    activePoiIndex = $bindable(-1),
    isPoiSelection = false,
    onClose,
    onSelectPoi,
    poiCount = 0,
    highlightImageMarker,
    showGalery,
    isRallyMode = false,
    rallyQuestion = null,
    onSubmitRallyAnswer,
  }: TrailPoiPopupProps = $props();

  let position = $state({ x: 24, y: 24 });
  let dragOffset = $state({ x: 0, y: 0 });
  let isDragging = $state(false);
  let isImageLoading = $state(true);
  let showRallyQuestion = $state(false);
  let selectedRallyAnswer = $state<number | null>(null);

  let hasImages = $derived(imageUrls.some(Boolean));
  let hasMultipleImages = $derived(imageUrls.filter(Boolean).length > 1);
  let activeImage = $derived(imageUrls[activePoiIndex]);
  let popupTitle = $derived(length > 0 ? `${title} · ${length} km` : title);
  let showPoiNavigation = $derived.by(
    () => isPoiSelection && poiCount > 1 && !isRallyMode,
  );
  let canAnswerRallyQuestion = $derived.by(() => {
    if (!rallyQuestion) return false;
    if (rallyQuestion.questionType === "slider") {
      const [minimum, maximum, step] = rallyQuestion.answerOptions.map(Number);
      return (
        rallyQuestion.answerOptions.length >= 3 &&
        rallyQuestion.answerOptions.slice(0, 3).every((option) => option.trim()) &&
        Number.isFinite(minimum) &&
        Number.isFinite(maximum) &&
        Number.isFinite(step) &&
        minimum < maximum &&
        step > 0
      );
    }
    return (
      rallyQuestion.answerOptions.length > 0 &&
      rallyQuestion.answerOptions.some((option) => option.trim())
    );
  });
  let separateImageAndDescription = $derived.by(
    () => !showPoiNavigation && hasImages && !hasMultipleImages,
  );

  onMount(() => {
    const popupWidth = Math.min(window.innerWidth * 0.92, 360);
    position = {
      x: Math.max(24, window.innerWidth - popupWidth - 24),
      y: 24,
    };
  });

  function beginDrag(event: PointerEvent) {
    isDragging = true;
    dragOffset = {
      x: event.clientX - position.x,
      y: event.clientY - position.y,
    };
  }

  function updateDrag(event: PointerEvent) {
    if (!isDragging) {
      return;
    }

    position = {
      x: event.clientX - dragOffset.x,
      y: event.clientY - dragOffset.y,
    };
  }

  function stopDrag() {
    isDragging = false;
  }

  function openRallyQuestion() {
    if (!rallyQuestion || !canAnswerRallyQuestion) return;
    selectedRallyAnswer =
      rallyQuestion.questionType === "slider"
        ? Number(rallyQuestion.answerOptions[0])
        : rallyQuestion.questionType === "select"
          ? 0
          : null;
    showRallyQuestion = true;
  }

  function submitRallyAnswer() {
    if (selectedRallyAnswer === null) return;
    onSubmitRallyAnswer?.(selectedRallyAnswer);
  }

  function showPreviousImage() {
    if (!imageUrls.length) {
      return;
    }
    const previous = activePoiIndex;
    for (let offset = 0; offset < imageUrls.length; offset++) {
      activePoiIndex = (activePoiIndex - 1 + imageUrls.length) % imageUrls.length;
      if (imageUrls[activePoiIndex]) break;
    }
    isImageLoading = true;
    highlightImageMarker(activePoiIndex, previous);
  }

  function showNextImage() {
    if (!imageUrls.length) {
      return;
    }
    const previous = activePoiIndex;
    for (let offset = 0; offset < imageUrls.length; offset++) {
      activePoiIndex = (activePoiIndex + 1) % imageUrls.length;
      if (imageUrls[activePoiIndex]) break;
    }
    isImageLoading = true;
    highlightImageMarker(activePoiIndex, previous);
  }
</script>

<svelte:window onpointermove={updateDrag} onpointerup={stopDrag} />

<div
  class="trail-popup"
  class:trail-popup--image-separated={separateImageAndDescription}
  style={`left:${position.x}px; top:${position.y}px;`}
  role="dialog"
  aria-modal="true"
>
  <div
    class="trail-popup__header"
    data-drag-handle="true"
    role="group"
    aria-label="POI-Fenster verschieben"
    onpointerdown={beginDrag}
  >
    <div class="trail-popup__title">{popupTitle}</div>
    <button
      class="trail-popup__close"
      type="button"
      aria-label="Popup schließen"
      onpointerdown={() => onClose?.(activePoiIndex)}
    >
      ×
    </button>
  </div>

  {#if showRallyQuestion && rallyQuestion}
    <div class="trail-popup__question" aria-label="Rallyfrage">
      <p class="trail-popup__question-text">{rallyQuestion.questionText}</p>
      {#if rallyQuestion.questionType === "radio"}
        {#each rallyQuestion.answerOptions as option, index}
          <label class="trail-popup__answer-option">
            <input
              type="radio"
              name="rally-answer"
              bind:group={selectedRallyAnswer}
              value={index}
            />
            {option}
          </label>
        {/each}
      {:else if rallyQuestion.questionType === "select"}
        <label class="trail-popup__answer-select">
          Antwort
          <select bind:value={selectedRallyAnswer}>
            {#each rallyQuestion.answerOptions as option, index}
              <option value={index}>{option}</option>
            {/each}
          </select>
        </label>
      {:else}
        <label class="trail-popup__answer-slider">
          <span>{selectedRallyAnswer}</span>
          <input
            type="range"
            min={Number(rallyQuestion.answerOptions[0])}
            max={Number(rallyQuestion.answerOptions[1])}
            step={Number(rallyQuestion.answerOptions[2])}
            bind:value={selectedRallyAnswer}
          />
        </label>
      {/if}
      <button
        class="trail-popup__answer-submit"
        type="button"
        disabled={!canAnswerRallyQuestion || selectedRallyAnswer === null}
        onclick={submitRallyAnswer}
      >
        Antworten
      </button>
    </div>
  {:else if hasImages}
    {#if !isPoiSelection}
      <div class="trail-popup__media">
        <div class="trail-popup__image-container">
          {#if isImageLoading}
            <div class="trail-popup__loading">
              <div class="trail-popup__spinner"></div>
            </div>
          {/if}

          <img
            class="trail-popup__image"
            class:trail-popup__image--loaded={!isImageLoading}
            onpointerdown={(e)=>{e.stopPropagation();showGalery()}}
            src={activeImage}
            alt={imageAlts[activePoiIndex]}
            onload={() => (isImageLoading = false)}
            onerror={() => (isImageLoading = false)}
          />
        </div>
        <div class="trail-popup__controls">
          <button
            class="trail-popup__control"
            type="button"
            onpointerdown={showPreviousImage}
            aria-label="Vorheriges Bild"
          >
            ←
          </button>
          <button
            class="trail-popup__image-counter"
            type="button"
            onpointerdown={() => onSelectPoi?.(activePoiIndex)}
          >
            Zu Sehenswürdigkeit({activePoiIndex +
              1}/{imageUrls.length})
          </button>
          <button
            class="trail-popup__control"
            type="button"
            onpointerdown={showNextImage}
            aria-label="Nächstes Bild"
          >
            →
          </button>
        </div>
      </div>
    {:else}
      <div class="trail-popup__image-container">
        {#if isImageLoading}
          <div class="trail-popup__loading">
            <div class="trail-popup__spinner"></div>
          </div>
        {/if}
        <img
          class="trail-popup__image trail-popup__image--single trail-popup__image--standalone"
          class:trail-popup__image--loaded={!isImageLoading}
          onpointerdown={(e)=>{e.stopPropagation();showGalery()}}
          src={imageUrls[activePoiIndex]}
          alt={title}
          onload={() => (isImageLoading = false)}
          onerror={() => (isImageLoading = false)}
        />
      </div>
    {/if}
  {/if}

  {#if isRallyMode && isPoiSelection && rallyQuestion}
    <button
      class="trail-popup__question-toggle"
      type="button"
      onclick={openRallyQuestion}
      disabled={!canAnswerRallyQuestion}
    >
      Frage beantworten
    </button>
  {/if}

  {#if showPoiNavigation}
    <div
      class="trail-popup__poi-nav"
      role="navigation"
      aria-label="POI-Auswahl"
    >
      <button
        class="trail-popup__nav-button"
        type="button"
        aria-label="Vorheriger POI"
        onpointerdown={() => onSelectPoi?.(Math.max(0, activePoiIndex - 1))}
        disabled={activePoiIndex <= 0}
      >
        vorherige
      </button>
      <span class="trail-popup__poi-counter"
        >{activePoiIndex + 1}/{poiCount}</span
      >
      <button
        class="trail-popup__nav-button"
        type="button"
        aria-label="Nächster POI"
        onpointerdown={() =>
          onSelectPoi?.(Math.min(poiCount - 1, activePoiIndex + 1))}
        disabled={activePoiIndex >= poiCount - 1}
      >
        nächste
      </button>
    </div>
  {/if}

  {#if description}
    <div class="trail-popup__content">
      <div class="trail-popup__description">{description}</div>
    </div>
  {/if}
</div>

<style>
  .trail-popup {
    position: absolute;
    z-index: 2500;
    width: min(92vw, 360px);
    max-width: 360px;
    max-height: min(80vh, 560px);
    display: flex;
    flex-direction: column;
    border-radius: 0.85rem;
    background: rgba(255, 255, 255, 0.97);
    color: #1f2937;
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.24);
    overflow: hidden;
    pointer-events: auto;
  }

  .trail-popup__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.8rem 0.9rem;
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
    cursor: move;
    user-select: none;
  }

  .trail-popup__title {
    font-weight: 700;
    line-height: 1.3;
    flex: 1;
  }

  .trail-popup__poi-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.65rem 0.75rem;
  }

  .trail-popup__poi-counter {
    flex: 0 0 auto;
    font-size: 0.85rem;
    color: #172033;
    font-weight: 700;
    min-width: 3rem;
    text-align: center;
  }

  .trail-popup__nav-button {
    flex: 1 1 0;
    border: 2px solid #172033;
    border-radius: 0.35rem;
    padding: 0.45rem 0.7rem;
    background: #ffffff;
    color: #172033;
    font: inherit;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
  }

  .trail-popup__nav-button:hover,
  .trail-popup__nav-button:focus-visible {
    background: #facc15;
    border-color: #facc15;
    color: #172033;
    outline: 2px solid #ffffff;
    outline-offset: 2px;
  }

  .trail-popup__nav-button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .trail-popup__close {
    border: none;
    background: transparent;
    color: #475569;
    font-size: 1.3rem;
    line-height: 1;
    cursor: pointer;
    padding: 0.1rem 0.25rem;
  }

  .trail-popup__image {
    display: block;
    width: 100%;
    max-height: 220px;
    object-fit: contain;
    object-position: center;
    background: #f8fafc;
    opacity: 0;
    transition: opacity 0.3s ease;
  }

  .trail-popup__image--single {
    max-height: 260px;
  }

  .trail-popup__image--loaded {
    opacity: 1;
  }

  .trail-popup__image-container {
    position: relative;
    width: 100%;
    background: #f8fafc;
    overflow: hidden;
    flex-shrink: 0;
  }

  .trail-popup__media .trail-popup__image-container {
    max-height: 220px;
  }

  .trail-popup__image--standalone {
    display: block;
    max-height: 260px;
    border-bottom: 1px solid #e2e8f0;
  }

  .trail-popup__image-container:has(.trail-popup__image--single) {
    max-height: 260px;
  }

  .trail-popup__loading {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: rgba(0, 0, 0, 0.05);
    z-index: 1;
  }

  .trail-popup__spinner {
    width: 28px;
    height: 28px;
    border: 3px solid rgba(0, 0, 0, 0.1);
    border-top-color: #1f2937;
    border-radius: 50%;
    animation: trail-popup-spinner-spin 0.8s linear infinite;
  }

  @keyframes trail-popup-spinner-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .trail-popup__media {
    border-bottom: 1px solid #e2e8f0;
  }

  .trail-popup__controls {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 0.6rem;
    padding: 0.55rem 0.75rem;
  }

  .trail-popup__control {
    border: 2px solid #172033;
    background: #ffffff;
    border-radius: 999px;
    width: 2rem;
    height: 2rem;
    color: #172033;
    font-weight: 800;
    cursor: pointer;
  }

  .trail-popup__image-counter {
    border: 2px solid #172033;
    background: #ffffff;
    border-radius: 0.375rem;
    padding: 0.5rem 0.75rem;
    cursor: pointer;
    font-size: 0.875rem;
    color: #172033;
    font-weight: 800;
    transition: all 0.2s ease;
  }

  .trail-popup__control:hover,
  .trail-popup__control:focus-visible,
  .trail-popup__image-counter:hover {
    background-color: #facc15;
    border-color: #facc15;
    color: #172033;
    outline: 2px solid #172033;
    outline-offset: 2px;
  }

  .trail-popup__content {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
  }

  .trail-popup__question {
    display: grid;
    gap: 0.65rem;
    padding: 0.9rem 1rem;
    overflow-y: auto;
  }

  .trail-popup__question-text {
    margin: 0;
    font-weight: 700;
    line-height: 1.4;
  }

  .trail-popup__answer-option,
  .trail-popup__answer-select,
  .trail-popup__answer-slider {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }

  .trail-popup__answer-slider {
    flex-direction: column;
    align-items: stretch;
  }

  .trail-popup__answer-select select,
  .trail-popup__answer-slider input {
    width: 100%;
  }

  .trail-popup__question-toggle,
  .trail-popup__answer-submit {
    margin: 0.7rem 0.9rem;
    padding: 0.6rem 0.8rem;
    border: 0;
    border-radius: 0.4rem;
    background: #176b87;
    color: #fff;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }

  .trail-popup__answer-submit {
    margin: 0;
  }

  .trail-popup__question-toggle:disabled,
  .trail-popup__answer-submit:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .trail-popup--image-separated .trail-popup__content {
    border-top: none;
    margin-top: 0;
    max-height: min(32vh, 240px);
    display: block;
  }

  .trail-popup__description {
    padding: 0.9rem 1rem 1rem;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
  }
</style>
