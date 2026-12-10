<script lang="ts">
  import { onMount } from "svelte";
  import "../styles.css";
  import { authClient } from "$lib/auth-client";
  import { goto } from "$app/navigation";
  import { page } from "$app/stores";
  import { layoutConfig } from "$lib/config";
  import { getDeviceCategory } from "$lib/deviceDetection";
  const { longPressTime } = layoutConfig;

  import type { UserWithRolesAndClaims } from "$lib/auth.d";

  let user: UserWithRolesAndClaims = $state(null as any);
  let showLoginForm = $state(false);
  let loginError: string | null = $state(null);
  let login: { email: string; password: string } = {
    email: "",
    password: "",
  };
  let { children } = $props();

  let isTouchDevice = $state(false);
  let isMobileLayout = $state(false);
  let isMobileDevice = $state(false);
  let isDesktopDevice = $state(false);
  let isMenuOpen = $state(false);
  let isTrailFocused = $state(false);
  let isNavigationOptionsOpen = $state(false);
  let isRallyMode = $state(false);
  let isTrailListDisplayed = $state(true);
  let navigationInstructions = $state(false);
  let navigationDistances = $state(false);
  let navigationTracking = $state(false);
  let longPressTimer: number | null = null;
  let suppressNextClick = false;
  let topbar: HTMLElement | null = null;
  let isWanderwegePage = $derived.by(
    () =>
      $page.url.pathname.toLowerCase().replace(/\/+$/, "") === "/wanderwege",
  );
  let isTrailMakingPage = $derived(
    $page.url.pathname === "/wanderwegErstellen",
  );
  let wanderwegeSearchQuery = $state("");
  let wanderwegeSearchTimer: ReturnType<typeof setTimeout> | null = null;

  onMount(() => {
    const sendRallyMode = () => {
      window.dispatchEvent(
        new CustomEvent("wanderwege-rally-mode-change", {
          detail: isRallyMode,
        }),
      );
    };
    const requestRallyMode = () => sendRallyMode();
    const syncTrailListDisplay = (event: Event) => {
      isTrailListDisplayed = (event as CustomEvent<boolean>).detail;
    };
    const syncTrailFocus = (event: Event) => {
      isTrailFocused = (event as CustomEvent<boolean>).detail;
      if (!isTrailFocused) {
        isNavigationOptionsOpen = false;
        navigationInstructions = false;
        navigationDistances = false;
        navigationTracking = false;
        dispatchNavigationSettings();
      }
    };
    const syncNavigationTracking = (event: Event) => {
      navigationTracking = (event as CustomEvent<boolean>).detail;
    };
    const clearWanderwegeQuickSearch = () => {
      if (wanderwegeSearchTimer) {
        clearTimeout(wanderwegeSearchTimer);
        wanderwegeSearchTimer = null;
      }
      wanderwegeSearchQuery = "";
    };
    window.addEventListener("wanderwege-trail-focus", syncTrailFocus);
    window.addEventListener("wanderwege-request-rally-mode", requestRallyMode);
    window.addEventListener(
      "wanderwege-trail-list-display",
      syncTrailListDisplay,
    );
    window.addEventListener(
      "wanderwege-navigation-tracking-state",
      syncNavigationTracking,
    );
    window.addEventListener(
      "clear-wanderwege-quick-search",
      clearWanderwegeQuickSearch,
    );
    void mountHandler();
    return () => {
      window.removeEventListener("wanderwege-trail-focus", syncTrailFocus);
      window.removeEventListener(
        "wanderwege-request-rally-mode",
        requestRallyMode,
      );
      window.removeEventListener(
        "wanderwege-trail-list-display",
        syncTrailListDisplay,
      );
      window.removeEventListener(
        "wanderwege-navigation-tracking-state",
        syncNavigationTracking,
      );
      window.removeEventListener(
        "clear-wanderwege-quick-search",
        clearWanderwegeQuickSearch,
      );
    };
  });

  async function mountHandler() {
    const deviceCategory = getDeviceCategory(navigator.userAgent);
    isMobileDevice = deviceCategory === "mobile";
    isDesktopDevice = deviceCategory === "desktop";

    const response = await authClient.getSession();
    if (response && response.data) {
      user = response.data.user;
    }

    const mobileQuery = window.matchMedia("(max-width: 720px)");
    const touchQuery = window.matchMedia("(pointer: coarse)");

    const syncLayoutFlags = () => {
      isMobileLayout = mobileQuery.matches;
      isTouchDevice = touchQuery.matches || navigator.maxTouchPoints > 0;
    };

    syncLayoutFlags();
    mobileQuery.addEventListener("change", syncLayoutFlags);
    touchQuery.addEventListener("change", syncLayoutFlags);
  }

  let isCompactHeader = $derived.by(
    () => isMobileLayout && isTouchDevice && !isMenuOpen,
  );

  function parseList(value: unknown): string[] {
    if (!value) return [];
    if (Array.isArray(value))
      return value.filter((item): item is string => typeof item === "string");
    if (typeof value === "string") {
      try {
        const parsed = JSON.parse(value);
        return parseList(parsed);
      } catch {
        return [value];
      }
    }
    if (value instanceof Set)
      return Array.from(value).filter(
        (item): item is string => typeof item === "string",
      );
    return [];
  }

  let canAccessTrail = $derived.by(() => {
    if (user) {
      return parseList(user.claims).includes("trailMaking");
    } else {
      return false;
    }
  });

  let isAdmin = $derived.by(() => {
    if (user) {
      return parseList(user.roles).includes("admin");
    } else {
      return false;
    }
  });

  function clearLongPress() {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function beginLongPress(action: () => void, event?: Event) {
    const pointerEvent = event as PointerEvent | undefined;

    if (
      !isTouchDevice ||
      !pointerEvent ||
      pointerEvent.pointerType === "mouse"
    ) {
      return;
    }

    clearLongPress();
    suppressNextClick = false;
    longPressTimer = window.setTimeout(() => {
      clearLongPress();
      suppressNextClick = true;
      action();
    }, longPressTime);
  }

  function runAction(action: () => void, event?: Event) {
    const pointerEvent = event as PointerEvent | undefined;

    if (
      pointerEvent &&
      pointerEvent instanceof PointerEvent &&
      pointerEvent.pointerType !== "mouse"
    ) {
      beginLongPress(action, pointerEvent);
      return;
    }

    action();
  }

  function handleClick(action: () => void, event?: Event) {
    const pointerEvent = event as PointerEvent | undefined;

    if (
      pointerEvent &&
      pointerEvent instanceof PointerEvent &&
      pointerEvent.pointerType !== "mouse"
    ) {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }

      action();
      return;
    }

    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }

    action();
  }

  function activateHeader() {
    if (isMobileLayout && isTouchDevice) {
      isMenuOpen = true;
    }
  }

  function toggleMenu() {
    isMenuOpen = !isMenuOpen;
    if (isMenuOpen) {
      clearLongPress();
      window.dispatchEvent(
        new CustomEvent("wanderwege-request-trail-list-display"),
      );
    }
  }

  function dispatchNavigationSettings() {
    window.dispatchEvent(
      new CustomEvent("wanderwege-navigation-settings", {
        detail: {
          instructions: navigationInstructions,
          distances: navigationDistances,
          tracking: navigationTracking,
        },
      }),
    );
  }

  async function signIn(e: SubmitEvent) {
    e.preventDefault();
    loginError = null;
    const { error } = await authClient.signIn.email({
      email: login.email,
      password: login.password,
      rememberMe: true,
    });

    if (error) {
      loginError = error.message ?? "Login fehlgeschlagen";
      return;
    }

    const response = await authClient.getSession();
    if (response && response.data) {
      user = response.data.user;
    }
    showLoginForm = false;

    login = { email: "", password: "" };
  }

  async function signOut() {
    await authClient.signOut();
    user = null as any;
    goto("/");
  }

  function registerColor(html: HTMLElement | null) {
    if (!html) {
      return;
    }

    html.style.background =
      "rgb(" +
      Math.floor(Math.random() * 256) +
      "," +
      Math.floor(Math.random() * 256) +
      "," +
      Math.floor(Math.random() * 256) +
      ")";
  }

  function toggleWanderwegeSearch() {
    window.dispatchEvent(new CustomEvent("toggle-wanderwege-search"));
  }

  function toggleRallyMode() {
    isRallyMode = !isRallyMode;
    window.dispatchEvent(
      new CustomEvent("wanderwege-rally-mode-change", {
        detail: isRallyMode,
      }),
    );
    isMenuOpen = false;
  }

  function updateWanderwegeSearch() {
    if (wanderwegeSearchTimer) clearTimeout(wanderwegeSearchTimer);
    wanderwegeSearchTimer = setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent("wanderwege-global-search", {
          detail: wanderwegeSearchQuery,
        }),
      );
      clearTimeout(wanderwegeSearchTimer!);
      wanderwegeSearchTimer = null;
    }, 1000);
  }
  function quickSearch(e: KeyboardEvent) {
    if (e.key == "Enter") {
      window.dispatchEvent(
        new CustomEvent("wanderwege-global-search", {
          detail: wanderwegeSearchQuery,
        }),
      );
      clearTimeout(wanderwegeSearchTimer!);
      wanderwegeSearchTimer = null;
    } else {
      return;
    }
  }
</script>

<div class="app-shell">
  <header
    role="presentation"
    class:compact={isCompactHeader}
    class="topbar"
    bind:this={topbar}
    onpointerdown={() => registerColor(topbar)}
  >
    <div
      class="brand-row"
      class:has-search={isWanderwegePage}
      role="presentation"
    >
      <div class="brand-stack">
        <h1>
          <a
            class="button secondary"
            href="/wanderwege"
            onpointerdown={(event) => {
              event.stopPropagation();
              runAction(() => goto("/wanderwege"), event);
            }}
            onpointerup={clearLongPress}
            onpointerleave={clearLongPress}
            onpointercancel={clearLongPress}
          >
            𖠿
          </a>
        </h1>
      </div>

      {#if isWanderwegePage}
        <div class="search-group">
          <input
            class="topbar-search"
            type="search"
            aria-label="Wanderwege suchen"
            placeholder="suchen"
            bind:value={wanderwegeSearchQuery}
            oninput={updateWanderwegeSearch}
            onkeydown={quickSearch}
            onpointerdown={(event) => event.stopPropagation()}
          />
          <button
            type="button"
            class="button secondary search-toggle"
            aria-label="Suche öffnen oder schließen"
            onpointerdown={(event) => {
              event.stopPropagation();
              toggleWanderwegeSearch();
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M4 5h16l-6.5 7.5v5l-3 1v-6L4 5z" />
            </svg>
          </button>
        </div>
      {/if}

      <button
        type="button"
        class="menu-toggle"
        aria-label={isMenuOpen ? "Menü schließen" : "Menü öffnen"}
        aria-expanded={isMenuOpen}
        aria-controls="main-menu"
        onpointerdown={(event) => {
          event.stopPropagation();
          toggleMenu();
        }}
      >
        ☰
      </button>
    </div>

    {#if isMenuOpen}
      <div class="header-panel dropdown" id="main-menu">
        {#if isWanderwegePage || isTrailMakingPage}
          {#if isWanderwegePage && isTrailListDisplayed}
            <button
              type="button"
              class="button secondary"
              aria-pressed={isRallyMode}
              onclick={(event) => {
                event.stopPropagation();
                toggleRallyMode();
              }}
            >
              {isRallyMode ? "Rally Modus" : "Wanderwege"}
            </button>
          {/if}
          {#if isMobileDevice}
            <button
              type="button"
              class="button secondary"
              aria-expanded={isNavigationOptionsOpen}
              aria-controls="navigation-options"
              onpointerdown={(event) => {
                event.stopPropagation();
                isNavigationOptionsOpen = !isNavigationOptionsOpen;
              }}
            >
              Navigation
            </button>
          {/if}
          {#if isMobileDevice && isNavigationOptionsOpen}
            <div
              class="navigation-options"
              id="navigation-options"
              role="group"
              aria-label="Navigationseinstellungen"
              onpointerdown={(event) => event.stopPropagation()}
            >
              {#if isWanderwegePage && isTrailFocused}
                <label>
                  <input
                    type="checkbox"
                    bind:checked={navigationInstructions}
                    onchange={dispatchNavigationSettings}
                  />
                  Wegbeschreibung anzeigen
                </label>
                <label class:disabled={!navigationInstructions}>
                  <input
                    type="checkbox"
                    bind:checked={navigationDistances}
                    disabled={!navigationInstructions}
                    onchange={dispatchNavigationSettings}
                  />
                  Distanzen anzeigen
                </label>
              {/if}
              <label>
                <input
                  type="checkbox"
                  bind:checked={navigationTracking}
                  onchange={dispatchNavigationSettings}
                />
                Standort verfolgen
              </label>
              <button
                type="button"
                class="button secondary"
                disabled={navigationTracking}
                onclick={(event) => {
                  event.stopPropagation();
                  window.dispatchEvent(
                    new CustomEvent("wanderwege-center-user-location"),
                  );
                  isMenuOpen = false;
                }}
              >
                Mein Standort
              </button>
            </div>
          {/if}
          {#if isWanderwegePage && isTrailFocused && isDesktopDevice && !isRallyMode}
            <button
              type="button"
              class="button primary"
              onpointerdown={(event) => {
                event.stopPropagation();
                isMenuOpen = false;
                window.dispatchEvent(
                  new CustomEvent("open-wanderwege-print-options"),
                );
              }}
            >
              Drucken
            </button>
          {/if}
        {/if}
        {#if user}
          <div class="user-row">
            {#if user && (canAccessTrail || isAdmin)}
              <button
                type="button"
                class="button secondary"
                onpointerdown={(event) => {
                  event.stopPropagation();
                  runAction(() => goto("/wanderwegErstellen"), event);
                }}
                onpointerup={clearLongPress}
                onpointerleave={clearLongPress}
                onpointercancel={clearLongPress}
              >
                Wanderweg erstellen
              </button>
            {/if}

            {#if user && isAdmin}
              <button
                type="button"
                class="button primary"
                onpointerdown={(event) => {
                  event.stopPropagation();
                  runAction(() => goto("/user/admin"), event);
                }}
                onpointerup={clearLongPress}
                onpointerleave={clearLongPress}
                onpointercancel={clearLongPress}
              >
                Admin
              </button>
            {/if}

            <a
              class="user-box"
              href="/user/editUser"
              onpointerdown={(event) => {
                event.stopPropagation();
                runAction(() => goto("/user/editUser"), event);
              }}
              onpointerup={clearLongPress}
              onpointerleave={clearLongPress}
              onpointercancel={clearLongPress}
            >
              {#if user && user.image != ""}
                <img
                  src={user.image}
                  alt="Profilbild"
                  class="profile-picture"
                />
              {/if}
              <div>
                <p class="caption">Angemeldet als</p>
                <strong>{user ? user.name : ""}</strong>
              </div>
            </a>
            <button
              type="button"
              class="button secondary"
              onpointerdown={(event) => {
                event.stopPropagation();
                runAction(() => void signOut(), event);
              }}
              onpointerup={clearLongPress}
              onpointerleave={clearLongPress}
              onpointercancel={clearLongPress}
            >
              Logout
            </button>
          </div>
        {:else}
          <div class="header-actions">
            {#if showLoginForm}
              <form
                class="login-form-inline"
                role="presentation"
                onsubmit={(e) => signIn(e)}
                onpointerdown={(e) => e.stopPropagation()}
              >
                <div class="login-row">
                  <label>
                    Email
                    <input type="email" bind:value={login.email} required />
                  </label>

                  <label>
                    Passwort
                    <input
                      type="password"
                      bind:value={login.password}
                      required
                      minlength="8"
                    />
                  </label>

                  <div class="login-actions-row">
                    <button type="submit" class="button primary login-submit">
                      Anmelden
                    </button>
                    <button
                      type="button"
                      class="button secondary"
                      onpointerdown={(event) =>
                        runAction(() => (showLoginForm = false), event)}
                      onclick={(event) => {
                        event.preventDefault();
                        handleClick(() => (showLoginForm = false), event);
                      }}
                      onpointerup={clearLongPress}
                      onpointerleave={clearLongPress}
                      onpointercancel={clearLongPress}
                    >
                      Abbrechen
                    </button>
                  </div>
                </div>

                {#if loginError}
                  <p class="error">{loginError}</p>
                {/if}
              </form>
            {:else}
              <button
                type="button"
                class="button primary"
                onpointerdown={(event) => {
                  event.stopPropagation();
                  runAction(() => (showLoginForm = true), event);
                }}
                onpointerup={clearLongPress}
                onpointerleave={clearLongPress}
                onpointercancel={clearLongPress}
              >
                Einloggen
              </button>
              <a
                class="button secondary"
                href="/user/signup"
                onpointerdown={(event) => {
                  event.stopPropagation();
                  runAction(() => goto("/user/signup"), event);
                }}
                onpointerup={clearLongPress}
                onpointerleave={clearLongPress}
                onpointercancel={clearLongPress}
              >
                Registrieren
              </a>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </header>
  <main class="content-area" class:trail-making={isTrailMakingPage}>
    {@render children()}
  </main>
</div>

<style>
  :global(body) {
    margin: 0;
  }

  .app-shell {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    min-height: 100svh;
    width: 100%;
    box-sizing: border-box;
    background: var(--accent-muted);
    color: var(--accent-text);
  }

  .topbar {
    display: flex;
    flex-direction: row;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    gap: clamp(0.7rem, 2vmin, 1rem);
    padding: clamp(0.9rem, 2.4vmin, 1.4rem) clamp(0.95rem, 3vmin, 1.25rem);
    background: var(--accent-surface);
    border-bottom: 1px solid var(--accent-border);
    box-shadow: 0 0.35rem 1.8rem rgba(15, 23, 42, 0.06);
    transition:
      padding 180ms ease,
      gap 180ms ease;
    position: relative;
    z-index: 3500;
  }

  .topbar.compact {
    gap: clamp(0.55rem, 1.6vmin, 0.75rem);
    padding: clamp(0.7rem, 2vmin, 1rem) clamp(0.8rem, 2.6vmin, 1rem);
  }

  .brand-row {
    display: flex;
    flex-wrap: nowrap;
    justify-content: space-between;
    align-items: center;
    gap: clamp(0.6rem, 1.8vmin, 0.9rem);
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
  }

  .brand-row.has-search {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .search-group {
    display: flex;
    align-items: center;
    justify-self: center;
    width: min(100%, 27.2rem);
    min-width: 0;
    gap: 0.4rem;
  }

  .topbar-search {
    box-sizing: border-box;
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    padding: 0.65rem 0.8rem;
    border: 1px solid var(--accent-border);
    border-radius: 999px;
    background: var(--accent-surface);
    color: var(--accent-900);
    font: inherit;
  }

  .topbar-search:focus {
    outline: 2px solid var(--accent-600);
    outline-offset: 2px;
  }

  .search-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 2.8rem;
    min-height: 2.8rem;
    padding: 0.6rem;
  }

  .button.search-toggle {
    width: 2.8rem;
    min-width: 2.8rem;
    padding: 0.6rem;
  }

  .search-toggle svg {
    width: 1.25rem;
    height: 1.25rem;
  }

  .brand-stack {
    display: flex;
    align-items: center;
  }

  h1 {
    margin: 0;
    font-size: clamp(1.35rem, 2.6vmin, 2rem);
    line-height: 1.05;
    color: var(--accent-900);
  }

  .menu-toggle {
    border: 1px solid var(--accent-border);
    background: var(--accent-surface);
    color: var(--accent-900);
    border-radius: 999px;
    min-height: clamp(2.2rem, 6vmin, 2.8rem);
    padding: 0.45rem 0.9rem;
    font-size: clamp(0.9rem, 2.2vmin, 1rem);
    font-weight: 700;
    cursor: pointer;
  }

  .header-panel {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: clamp(0.65rem, 2vmin, 0.9rem);
    flex-wrap: nowrap;
    flex-shrink: 0;
  }

  /* Dropdown presentation for the menu on every screen size */
  .header-panel.dropdown {
    position: absolute;
    top: 100%;
    right: clamp(0.95rem, 3vmin, 1.25rem);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    width: max-content;
    max-width: calc(100vw - 2rem);
    gap: clamp(0.45rem, 1.6vmin, 0.75rem);
    padding: clamp(0.6rem, 2vmin, 0.9rem);
    background: var(--accent-surface);
    border: 1px solid var(--accent-border);
    border-radius: 0 0 0.8rem 0.8rem;
    box-shadow: 0 0.6rem 1.2rem rgba(15, 23, 42, 0.08);
    z-index: 5000;
  }

  .navigation-options {
    display: grid;
    gap: 0.7rem;
    padding: 0.75rem;
    border: 1px solid var(--accent-border);
    border-radius: 0.6rem;
    background: var(--accent-muted);
  }

  .navigation-options label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-height: 2.75rem;
    padding: 0.45rem 0.6rem;
    border-radius: 0.5rem;
    color: var(--accent-text);
    font-size: 0.9rem;
    line-height: 1.3;
    cursor: pointer;
    transition:
      background-color 150ms ease,
      color 150ms ease;
  }

  .navigation-options label:hover:not(.disabled) {
    background: var(--accent-surface);
  }

  .navigation-options label.disabled {
    color: var(--accent-muted-text);
    cursor: not-allowed;
  }

  .navigation-options input[type="checkbox"] {
    appearance: none;
    position: relative;
    flex: 0 0 auto;
    width: 2.5rem;
    height: 1.45rem;
    margin: 0;
    border: 1px solid var(--accent-border);
    border-radius: 999px;
    background: #e2e8f0;
    cursor: pointer;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      box-shadow 150ms ease;
  }

  .navigation-options input[type="checkbox"]::before {
    content: "";
    position: absolute;
    top: 0.15rem;
    left: 0.15rem;
    width: 1.05rem;
    height: 1.05rem;
    border-radius: 50%;
    background: white;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.25);
    transition: transform 150ms ease;
  }

  .navigation-options input[type="checkbox"]:checked {
    border-color: var(--accent-600);
    background: var(--accent-600);
  }

  .navigation-options input[type="checkbox"]:checked::before {
    transform: translateX(1.05rem);
  }

  .navigation-options input[type="checkbox"]:focus-visible {
    outline: 2px solid var(--accent-600);
    outline-offset: 2px;
  }

  .navigation-options input[type="checkbox"]:disabled {
    background: #e2e8f0;
    cursor: not-allowed;
    opacity: 0.65;
  }

  .navigation-options input[type="checkbox"]:disabled::before {
    box-shadow: none;
  }

  .header-panel.dropdown .header-actions,
  .header-panel.dropdown .user-row {
    flex-direction: column;
    align-items: stretch;
    gap: clamp(0.6rem, 1.8vmin, 0.9rem);
  }

  .header-actions,
  .user-row {
    display: flex;
    gap: clamp(0.6rem, 1.8vmin, 0.9rem);
    align-items: center;
    justify-content: flex-end;
    width: auto;
    flex-wrap: nowrap;
    overflow-x: auto;
  }

  .user-box {
    display: flex;
    align-items: center;
    gap: clamp(0.7rem, 2vmin, 1rem);
    padding: clamp(0.7rem, 2vmin, 1rem) clamp(0.8rem, 2.6vmin, 1.1rem);
    border-radius: clamp(0.8rem, 2.2vmin, 1.1rem);
    background: var(--accent-muted);
    border: 1px solid var(--accent-border);
    color: inherit;
    text-decoration: none;
  }

  .profile-picture {
    width: clamp(2.2rem, 5.6vmin, 2.8rem);
    height: clamp(2.2rem, 5.6vmin, 2.8rem);
    border-radius: 9999px;
    object-fit: cover;
    border: 1px solid var(--accent-border);
  }

  .caption {
    margin: 0 0 0.25rem;
    font-size: clamp(0.72rem, 1.8vmin, 0.9rem);
    color: var(--accent-muted-text);
  }

  .login-form-inline {
    display: grid;
    gap: clamp(0.8rem, 2.4vmin, 1rem);
    padding: clamp(0.9rem, 2.8vmin, 1.25rem);
    border-radius: clamp(1rem, 3vmin, 1.4rem);
    background: var(--accent-surface);
    border: 1px solid var(--accent-border);
  }

  .login-row {
    display: grid;
    grid-template-columns: minmax(11rem, 1fr) minmax(11rem, 1fr) auto;
    gap: clamp(0.6rem, 1.8vmin, 0.9rem);
    align-items: end;
  }

  .login-actions-row {
    display: flex;
    gap: clamp(0.6rem, 1.8vmin, 0.9rem);
    flex-wrap: wrap;
    align-items: end;
  }

  .login-submit {
    white-space: nowrap;
  }

  .button {
    border: 1px solid transparent;
    border-radius: clamp(0.75rem, 2vmin, 1rem);
    padding: clamp(0.7rem, 2vmin, 0.95rem) clamp(0.8rem, 2.6vmin, 1.1rem);
    font-weight: 700;
    cursor: pointer;
    text-decoration: none;
    text-align: center;
    min-width: clamp(6rem, 16vmin, 8rem);
    font-size: clamp(0.9rem, 2.2vmin, 1rem);
    white-space: nowrap;
  }

  .button.primary {
    background: var(--accent-600);
    color: white;
  }

  .button.secondary {
    background: var(--accent-surface);
    color: var(--accent-900);
    border-color: var(--accent-border);
  }

  .button:hover {
    filter: brightness(0.95);
  }

  .error {
    margin: 0;
    color: var(--danger);
    font-size: clamp(0.8rem, 1.8vmin, 0.95rem);
  }

  .content-area {
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    padding: clamp(1rem, 3vmin, 1.5rem);
  }

  @media (max-width: 720px) {
    .content-area.trail-making {
      padding-bottom: 0;
    }

    .topbar {
      align-items: center;
    }

    .brand-row {
      justify-content: space-between;
      flex: 1 1 auto;
    }

    .header-panel {
      padding-top: 0;
      flex-shrink: 0;
    }

    .header-actions,
    .user-row {
      justify-content: flex-start;
      flex-direction: row;
      align-items: center;
      flex-wrap: nowrap;
    }

    .button {
      width: auto;
      min-width: 0;
    }

    .user-box {
      justify-content: flex-start;
    }

    .login-row {
      grid-template-columns: 1fr;
    }
  }
</style>
