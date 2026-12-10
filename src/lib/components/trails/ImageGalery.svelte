<script lang="ts">
  import type { ImageGaleryProps } from "./types";
  import { fly } from "svelte/transition";
  import { onMount } from "svelte";

  let {
    imageUrls = [],
    imageAlts = [],
    poiTitles = [],
    currentSlideItem = 0,
    closeGalery,
    showNavigation = true,
  }: ImageGaleryProps = $props();

  let flyX = $state(-500);
  let swipeStart: { x: number; y: number; pointerId: number } | null = null;
  const swipeThreshold = 50;

  const nextImage = () => {
    if (imageUrls.length < 2) return;
    flyX = -500;
    for (let offset = 0; offset < imageUrls.length; offset++) {
      currentSlideItem = (currentSlideItem + 1) % imageUrls.length;
      if (imageUrls[currentSlideItem]) break;
    }
  };
  const prevImage = () => {
    if (imageUrls.length < 2) return;
    flyX = 500;
    for (let offset = 0; offset < imageUrls.length; offset++) {
      currentSlideItem = (currentSlideItem - 1 + imageUrls.length) % imageUrls.length;
      if (imageUrls[currentSlideItem]) break;
    }
  };

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === "ArrowRight") {
      nextImage();
    } else if (event.key === "ArrowLeft") {
      prevImage();
    }
  }

  function handlePointerDown(event: PointerEvent) {
    if (!(event.target instanceof HTMLButtonElement)) {
      if (event.pointerType === "touch") {
        if (!event.isPrimary) return;

        if (
          event.target instanceof Element &&
          event.target.closest(".galleryWrapper")
        ) {
          swipeStart = {
            x: event.clientX,
            y: event.clientY,
            pointerId: event.pointerId,
          };
          return;
        }
      }

      swipeStart = null;
      closeGalery(currentSlideItem);
    }
  }

  function handlePointerUp(event: PointerEvent) {
    if (!swipeStart || swipeStart.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - swipeStart.x;
    const deltaY = event.clientY - swipeStart.y;
    swipeStart = null;

    if (
      Math.abs(deltaX) < swipeThreshold ||
      Math.abs(deltaX) <= Math.abs(deltaY)
    ) {
      closeGalery(currentSlideItem);
    } else if (deltaX < 0) {
      nextImage();
    } else {
      prevImage();
    }
  }

  function handlePointerCancel(event: PointerEvent) {
    if (swipeStart?.pointerId === event.pointerId) {
      swipeStart = null;
    }
  }

  onMount(() => {
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeydown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("keydown", handleKeydown);
    };
  });
</script>

<section class="galleryWrapper" aria-label="Bildergalerie">
  {#each [imageUrls[currentSlideItem]] as item (currentSlideItem)}
    <img
      in:fly={{ duration: 300, x: flyX, delay: 100 }}
      out:fly={{ duration: 300, x: -2 * flyX, opacity: 0 }}
      src={item}
      alt={imageAlts[currentSlideItem]}
      class="galery-image"
    />
  {/each}
  <p class="image-label">{poiTitles[currentSlideItem]}</p>
  {#if showNavigation && imageUrls.filter(Boolean).length > 1}
    <button
      class="btn"
      id="previous-image"
      onpointerdown={(e) => {
        e.stopPropagation();
        prevImage();
      }}>{"<"}</button
    >
    <button
      class="btn"
      id="next-image"
      onpointerdown={(e) => {
        e.stopPropagation();
        nextImage();
      }}>{">"}</button
    >
  {/if}
</section>

<style>
  .galleryWrapper {
    position: inherit;
    flex: 1 1 auto;
    min-height: 0;
    flex-direction: column;
    height: 100%;
    box-sizing: border-box;
    width: 100%;
    background: #263244;
    z-index: 1000;
    align-items: center;
    justify-content: center;
    overflow: visible;
    touch-action: pan-y;
  }
  .btn {
    border: 2px solid #172033;
    background: #ffffff;
    border-radius: 999px;
    width: 3rem;
    height: 4rem;
    color: #172033;
    font-weight: 800;
    font-size: 2rem;
    cursor: pointer;
  }
  .galery-image {
    position: absolute;
    width: 100%;
    height: 100%;
    object-fit: contain;
    max-height: 80vh;
    opacity: 1;
  }
  #previous-image {
    position: absolute;
    top: 50%;
    left: 1rem;
    transform: translateY(-50%);
  }
  #next-image {
    position: absolute;
    top: 50%;
    right: 1rem;
    transform: translateY(-50%);
  }
  .image-label {
    position: absolute;
    bottom: 0rem;
    left: 50%;
    transform: translateX(-50%);
    color: #ffffff;
    font-size: 1.4rem;
  }
</style>
