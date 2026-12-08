<script lang="ts">
  import "leaflet/dist/leaflet.css";
  import {
    Canvas,
    LatLng,
    Map as LeafletMap,
    Marker,
    Polyline,
    TileLayer,
    LatLngBounds,
    type LeafletMouseEvent,
    type LeafletEvent,
  } from "leaflet";
  import { getPath } from "./getPath.remote";
  import { onDestroy, onMount } from "svelte";
  import {
    savePoi,
    saveTrailPoiRelation,
    saveRalleyQuestions,
    deleteTrailPoiRelation,
    saveImage,
    setPrimaryPoi,
    deletePoi,
    loadForeignPoi,
  } from "./poiDB.remote";
  import {
    iconmaker,
    userLocationIcon,
    latlngsToDataobject,
    responseToLatlngs,
    compareTrailPosition,
    fileToBase64,
    crossmaker,
  } from "$lib/util";
  import { wanderwegErstellenConfig } from "$lib/config";
  import {
    allTrails,
    deleteTrail,
    getTrailPois,
    getTrail,
    saveTrail,
  } from "./trailDB.remote";
  import { pointOfInterest } from "$lib/pointOfInterest.svelte";
  import {
    createGPSLocationTracker,
    getGPSLocation,
    type GPSCoordinates,
  } from "$lib/navigation";
  const {
    colors,
    sizes,
    timeToSave,
    trailResolution,
    showFailureTime,
    poiDraggingDelay,
  } = wanderwegErstellenConfig;
  import ContextMenu from "$lib/components/trailMaking/ContextMenu.svelte";
  import TrailEditorPanel from "$lib/components/trailMaking/TrailEditorPanel.svelte";
  import PoiEditorPanel from "$lib/components/trailMaking/PoiEditorPanel.svelte";
  import Legend from "$lib/components/trailMaking/Legend.svelte";
  import MobileControls from "$lib/components/trailMaking/MobileControls.svelte";
  import TitleModal from "$lib/components/trailMaking/TitleModal.svelte";
  import { isMobileDevice as detectMobileDevice } from "$lib/deviceDetection";

  //leaflet map and the dom element
  let map: LeafletMap;
  //the set of polylines that make up the hiking trail
  let trail: Polyline[] = $state([]);

  //minimal data to fill in the list to select a trail for loading
  type TrailListItem = {
    id: string;
    title: string;
    author: string;
    editor?: string;
    created: string;
    updated?: string;
    published: boolean;
    publishedRalley: boolean;
    isRalley: boolean;
  };

  //list of all trails in the database for display in the load menu
  let listofTrails: TrailListItem[] = $state([] as TrailListItem[]);
  // variable to save the according timeout
  let waitToSave: ReturnType<typeof setTimeout> = $state(null as any);
  //saving some metadata to search for later
  type TrailMarkerEntry = Marker & {
    marker: Marker;
    borough?: string;
    city?: string;
    suburb?: string;
  };

  type TrailMarkerMetadata = Pick<
    TrailMarkerEntry,
    "city" | "borough" | "suburb"
  >;

  function wrapTrailMarker(marker: Marker): TrailMarkerEntry {
    return Object.assign(marker, { marker }) as TrailMarkerEntry;
  }
  //waypoint markers at the start and end of all the polylines for help editing the trail
  let trailMarkers: TrailMarkerEntry[] = $state([]);
  //variables tracking if the Trail is also a ralley and published as such
  let isRally = $state(false);
  let isPublishedRally = $state(false);

  let waypointTooFar: string[] = [];

  type PoiRelationData = {
    trailId: string;
    poiId: string;
    position1: number;
    position2: number;
    questionType: "radio" | "slider" | "select";
    questionText: string;
    answerOptions: string[];
    answer: number;
    connectedMarker: number;
  };

  //mark te location where validating the direction failed
  let validateDirectionMarker = new Marker([0, 0]).setIcon(
    iconmaker({
      size: sizes.directionValidationMarker,
      color: colors.directionValidation,
    }),
  );
  let validationPreviousMarker = new Marker([0, 0]).setIcon(
    crossmaker({
      size: 1.5,
      color: "black",
    }),
  );
  let validationNextMarker = new Marker([0, 0]).setIcon(
    crossmaker({
      size: 1.5,
      color: "black",
    }),
  );
  let validateDirectionMarkerVisible = $state(false);
  let directionValidationMessage = $state("");
  //are you editing the trail or the poi
  let editing = $state("trail") as "trail" | "poi";
  //is the onpointerdown listener for the trailmaker active?
  let makingTrail = $state(false);
  //keeping track of any async functions currently loading a piece of the trail,because some functions should wait for that to be done
  let loadingTrail = $state(0);
  //is the custom right-click menu showing?
  let showClickMenu = $state(false);
  //what was right-clicked on? currently marker or polyline
  let rightClickTargetType = $state(
    null as "marker" | "polyline" | "poi" | "map" | null,
  );
  //position of the target in the respective array
  let rightClickTargetIndex = $state(-1);
  //position of the right-click menu
  let menuPos = $state({ x: 0, y: 0 });
  //is the onpointerdown function to insert a marker active?
  let insertingWaypoint = $state(false);
  //list of points of interest
  let poiList = $state([]) as pointOfInterest[];
  let foreignPoi = $state([]) as pointOfInterest[];

  let foreignPoiMode = $state(false);
  let foreignPoiLoadArea = new Polyline([[0, 0]]);
  let selectingForeignPoiArea: "click" | "area" | "off" = "off";
  let keepForeignPoi = $state(false);
  //keeping track of the poi being moved to update trailposition when saved
  let poiPositionUpdate = $state(false);
  //keeping track if the poiCreator onpointerdown is running
  let creatingPoi = $state(false);

  let trailDescription = $state("");
  let published = $state(false);
  let trailTitle = $state("");
  //uuid from database
  let trailId = $state("");
  //has the path of the trail been updated since the last save?
  let trailUpdate = $state(false);
  let primaryPoi = $state("");

  // Mobile, Geolocation, and Camera State
  let isTouchDevice = $state(false);
  let isMobileLayout = $state(false);
  let isMobileDevice = $state(false);
  let hasGeolocation = $state(false);
  let hasCamera = $state(true);
  let isLocating = $state(false);
  let isTrackingLocation = $state(false);
  let userLocationMarker: Marker | null = null;

  // Title modal state for mobile
  let titleModalOpen = $state(false);
  let titleModalMode = $state<"trail" | "poi">("trail");
  let titleModalInitial = $state("");
  let pendingPoiLocation = $state<{ lat: number; lng: number } | null>(null);

  //to get a confimation step before deleting trails/poi
  let deleteQuery = $state(false);
  //<p> to display autor,editor and the times it happened
  let editorial = $state("Neu erstellter Wanderweg");
  let trailEditorial = "";
  //index of the currently selected point of interest whose data is displayed and can be edited
  let heroPoi = $state(-1);
  //fisrt option in the lst of trails to let the user know
  let trailLoadingStatus = $state("Lade Liste der Wanderwege");
  let pathFailureVisible = $state(false);
  let failureTooltipMessage = $state("");
  let pathFailureTimer: ReturnType<typeof setTimeout> | undefined = $state();
  let cameraInput = $state<HTMLInputElement | null>(null);
  let loadTrailQuery = $state(false);
  let streetSearchInput = $state("");

  let showPoiEditor: boolean = $state(false);

  //marker to move with the mouse when poicreator is active
  let poiCreatorMarker = new Marker({ lat: 0, lng: 0 });
  poiCreatorMarker.setIcon(
    iconmaker({ color: colors.editing, size: sizes.poiHero }),
  );
  let insertTrail = new Polyline([{ lat: 0, lng: 0 }]);

  function showFailureTooltip(message: string) {
    failureTooltipMessage = message;
    pathFailureVisible = true;
    clearTimeout(pathFailureTimer);
    pathFailureTimer = setTimeout(() => {
      pathFailureVisible = false;
      clearTimeout(pathFailureTimer);
      pathFailureTimer = undefined;
    }, showFailureTime);
  }

  // Helper to safely get event screen coordinates
  function getEventScreenPos(e: any): { x: number; y: number } {
    if (e.clientX !== undefined && e.clientY !== undefined) {
      return { x: e.clientX, y: e.clientY };
    }
    if (e.originalEvent) {
      if (
        e.originalEvent.clientX !== undefined &&
        e.originalEvent.clientX !== 0
      ) {
        return { x: e.originalEvent.clientX, y: e.originalEvent.clientY };
      }
      if (e.originalEvent.touches && e.originalEvent.touches.length > 0) {
        return {
          x: e.originalEvent.touches[0].clientX,
          y: e.originalEvent.touches[0].clientY,
        };
      }
      if (
        e.originalEvent.changedTouches &&
        e.originalEvent.changedTouches.length > 0
      ) {
        return {
          x: e.originalEvent.changedTouches[0].clientX,
          y: e.originalEvent.changedTouches[0].clientY,
        };
      }
    }
    if (e.latlng && map) {
      const pt = map.latLngToContainerPoint(e.latlng);
      const rect = map.getContainer().getBoundingClientRect();
      return { x: rect.left + pt.x, y: rect.top + pt.y };
    }
    return {
      x: typeof window !== "undefined" ? window.innerWidth / 2 - 100 : 100,
      y: typeof window !== "undefined" ? window.innerHeight / 2 - 100 : 100,
    };
  }

  //function to switch between editing pois and the trail
  function editorSwap() {
    if (editing === "trail") {
      if (waitToSave) {
        trailToDatabase();
      }
      if (trailTitle == "") {
        if (trailId == "") {
          foreignPoiMode = true;
        } else {
          return;
        }
      }
      if (makingTrail) {
        //turning off trail interactivity
        map.off("click");
        if (trailMarkers.length > 0) {
          trailMarkers[trailMarkers.length - 1].off("dragend");
        }
        makingTrail = false;
      } else if (insertingWaypoint) {
        map.off("click");
        insertingWaypoint = false;
      } else {
        trail.forEach((t) => {
          t.off("contextmenu");
          t.off("click");
        });
        trailMarkers.forEach(({ marker: m }) => {
          m.off("dragend");
          m.off("contextmenu");
          m.off("click");
        });
      }
      trailMarkers.forEach((m) => m.removeFrom(map));
      trail.forEach((t) =>
        t.setStyle({
          color: colors.inactiveTrail,
          weight: sizes.inactiveTrail,
        }),
      );
      //turning on poi interactivity
      poiList.forEach((p, i) => {
        p.marker.setIcon(
          iconmaker({ color: colors.poi, size: sizes.poi, number: i + 1 }),
        );

        p.marker.on("click", () => heromaker(p));
        p.marker.on("contextmenu", (e) => rightClickContextMenu(e));
      });
      map.getContainer().style.cursor = "all-scroll";

      if (heroPoi >= 0) {
        editorial =
          "Erstellt von " +
          poiList[heroPoi].author +
          " am " +
          poiList[heroPoi].created.toLocaleString() +
          " editiert von " +
          poiList[heroPoi].editor +
          " am " +
          poiList[heroPoi].edited.toLocaleString();

        poiList[heroPoi].marker.setIcon(
          iconmaker({
            color: colors.editing,
            size: sizes.poiHero,
            number: heroPoi + 1,
          }),
        );
        poiList[heroPoi].marker.dragging?.enable();
        poiList[heroPoi].marker.on("dragend", (e) => {
          poiList[heroPoi].lat = Number(e.target.getLatLng.lat);
          poiList[heroPoi].lng = Number(e.target.getLatLng.lng);
          if (trail.length > 0) {
            const id = poiList[heroPoi].id;
            poiList[heroPoi].positionInTrail(trail);
            poiList.sort(compareTrailPosition);
            heroPoi = poiList.findIndex((p) => p.id == id);
          }
        });
      }
      editing = "poi";
    } else {
      if (waitToSave) {
        poiToDatabase(heroPoi, foreignPoiMode);
      }
      editorial = trailEditorial;
      if (foreignPoiMode) {
        heroPoi = -1;
        foreignPoiMode = false;
      }
      if (selectingForeignPoiArea !== "off") {
        foreignPoiAreaSwitch("off");
      }
      //turning on trail interactivity
      trailMarkers.forEach((m) => {
        m.addTo(map);
        m.on("dragend", () => moveTrail(trailMarkers.indexOf(m)));
        m.on("contextmenu", (e) => rightClickContextMenu(e));
        m.on("click", (e) => {
          if (!makingTrail && !insertingWaypoint) rightClickContextMenu(e);
        });
      });
      trail.forEach((t) => {
        t.on("contextmenu", (e) => rightClickContextMenu(e));
        t.on("click", (e) => {
          if (isTouchDevice && !makingTrail && !insertingWaypoint)
            rightClickContextMenu(e);
        });
        t.setStyle({
          color: colors.path,
          weight: sizes.clickableTrail,
        });
      });
      map.getContainer().style.cursor = "all-scroll";
      editing = "trail";
      //turning off poi interactivity
      if (creatingPoi) {
        //if creatingPoi interactivity is already off
        map.off("click", poiCreatorClick);
        creatingPoi = false;
      } else {
        if (heroPoi >= 0) {
          poiList[heroPoi]?.marker.dragging?.disable();
          poiList[heroPoi]?.marker.off("dragend");
          foreignPoi[heroPoi]?.marker.dragging?.disable();
          foreignPoi[heroPoi]?.marker.off("dragend");
        }
        foreignPoi.forEach((p) => {
          p.marker.remove();
          p.marker.off("click").off("contextmenu");
        });

        poiList.forEach((p) => {
          p.marker.setIcon(
            iconmaker({ color: colors.inactivePoi, size: sizes.inactivePoi }),
          );
          p.marker.off("click").off("contextmenu");
        });
      }
    }
  }

  //clicking on the page stops displaying the right-click menu
  function onPageClick() {
    if (showClickMenu) {
      showClickMenu = false;
      if (
        rightClickTargetType === "marker" &&
        rightClickTargetIndex >= 0 &&
        rightClickTargetIndex < trailMarkers.length
      ) {
        trailMarkers[rightClickTargetIndex].dragging?.enable();
      } else if (
        rightClickTargetType === "poi" &&
        rightClickTargetIndex >= 0 &&
        rightClickTargetIndex < poiList.length
      ) {
        poiList[rightClickTargetIndex].marker.dragging?.enable();
      }
    }
  }

  function scheduleTrailSave() {
    if (loadingTrail > 0) return;
    clearTimeout(waitToSave);
    waitToSave = setTimeout(() => trailToDatabase(), timeToSave);
  }

  //displaying the menu to add or remove markers from the trail
  function rightClickContextMenu(e: any) {
    e.originalEvent?.stopPropagation();

    showClickMenu = true;
    //checking if the target is one of the trailmarkers
    if (trailMarkers.indexOf(e.target) >= 0) {
      rightClickTargetIndex = trailMarkers.indexOf(e.target);
      rightClickTargetType = "marker";
    } // checking if the target is a polyline in the trail
    else if (trail.indexOf(e.target) >= 0) {
      rightClickTargetIndex = trail.indexOf(e.target);
      rightClickTargetType = "polyline";
    } else if (poiList.some((p) => p.marker === e.target)) {
      rightClickTargetIndex = poiList.findIndex((p) => p.marker === e.target);
      rightClickTargetType = "poi";
    } else {
      rightClickTargetIndex = -1;
      rightClickTargetType = "map";
    }
    menuPos = getEventScreenPos(e);
  }

  // Geolocation helpers
  function updateUserLocationMarker(lat: number, lng: number) {
    if (lat < -90 || lat > 90) {
      console.log("lat has to be between -90 and 90");
      return;
    }
    if (lng < -180 || lng > 180) {
      console.log("lng has bot be between -180 and 180");
      return;
    }
    if (!map) return;
    if (!userLocationMarker) {
      userLocationMarker = new Marker([lat, lng], {
        icon: userLocationIcon(),
        pane: "markerPane",
        interactive: false,
      }).addTo(map);
    } else {
      userLocationMarker.setLatLng([lat, lng]);
    }
  }

  const locationTracker = createGPSLocationTracker({
    onLocation: ({ lat, lng }: GPSCoordinates) => {
      if (!isTrackingLocation) return;
      updateUserLocationMarker(lat, lng);
      map.panTo([lat, lng]);
    },
    onError: (error) => {
      console.error("GPS tracking error:", error);
      showFailureTooltip(
        error.message === "Geolocation is not supported"
          ? "Geolocation wird nicht unterstützt"
          : "GPS-Standort konnte nicht verfolgt werden",
      );
      window.dispatchEvent(
        new CustomEvent("wanderwege-navigation-tracking-state", {
          detail: false,
        }),
      );
    },
    onTrackingChange: (tracking) => {
      isTrackingLocation = tracking;
    },
  });

  function handleEditorNavigationSettings(event: Event) {
    const settings = (event as CustomEvent<{ tracking: boolean }>).detail;
    locationTracker.setTracking(settings.tracking);
  }

  async function locateUserOnce() {
    if (isTrackingLocation) return;
    try {
      const coords = await getUserGPSLocation();
      if (map)
        map.setView([coords.lat, coords.lng], Math.max(map.getZoom(), 16));
    } catch (err) {
      console.error("Could not determine user location", err);
    }
  }

  function getUserGPSLocation(): Promise<{ lat: number; lng: number }> {
    isLocating = true;
    return getGPSLocation()
      .then((coords) => {
        updateUserLocationMarker(coords.lat, coords.lng);
        return coords;
      })
      .catch((error: unknown) => {
        console.error("GPS error:", error);
        showFailureTooltip(
          error instanceof Error &&
            error.message === "Geolocation is not supported"
            ? "Geolocation wird nicht unterstützt"
            : "GPS-Standort konnte nicht ermittelt werden",
        );
        throw error;
      })
      .finally(() => {
        isLocating = false;
      });
  }

  async function addWaypointAtGPS() {
    try {
      const coords = await getUserGPSLocation();
      const latlng = new LatLng(coords.lat, coords.lng);

      if (
        trailTitle === "Namen Eingeben" &&
        trailMarkers.length === 0 &&
        isMobileLayout
      ) {
        titleModalInitial = "Neuer Wanderweg";
        titleModalMode = "trail";
        titleModalOpen = true;
      }

      if (trailMarkers.length === 0) {
        const firstMarker = new Marker(latlng, { draggable: true }).addTo(map);
        firstMarker.setIcon(
          iconmaker({ color: colors.trailStart, size: sizes.poiHero }),
        );
        firstMarker.on("dragend", () => moveTrail(0));
        firstMarker.on("contextmenu", rightClickContextMenu);
        firstMarker.on("click", (e) => {
          if (!makingTrail && !insertingWaypoint) rightClickContextMenu(e);
        });
        const firstTrailMarker = wrapTrailMarker(firstMarker);
        void populateTrailMarkerLocationInfo(firstTrailMarker);
        trailMarkers.push(firstTrailMarker);
        map.setView(latlng, Math.max(map.getZoom(), 15));
      } else {
        const prevIndex = trailMarkers.length - 1;
        const prevMarker = trailMarkers[prevIndex].marker;
        const prevLatLng = prevMarker.getLatLng();

        if (prevIndex === 0) {
          prevMarker.setIcon(
            iconmaker({ color: colors.trailStart, size: sizes.trailMarker }),
          );
        } else {
          prevMarker.setIcon(
            iconmaker({ color: colors.movableMarker, size: sizes.trailMarker }),
          );
        }
        prevMarker.dragging?.enable();

        const newMarker = new Marker(latlng, { draggable: true }).addTo(map);
        newMarker.setIcon(
          iconmaker({ color: colors.trailEnd, size: sizes.trailMarker }),
        );
        newMarker.on("dragend", () => moveTrail(trailMarkers.length));
        newMarker.on("contextmenu", rightClickContextMenu);
        newMarker.on("click", (e) => {
          if (!makingTrail && !insertingWaypoint) rightClickContextMenu(e);
        });
        const newTrailMarker = wrapTrailMarker(newMarker);
        void populateTrailMarkerLocationInfo(newTrailMarker);
        trailMarkers.push(newTrailMarker);

        const newPoly = new Polyline([prevLatLng, latlng], {
          color: colors.path,
          weight: sizes.clickableTrail,
        }).addTo(map);
        newPoly.on("contextmenu", rightClickContextMenu);
        newPoly.on("click", (e) => {
          if (!makingTrail && !insertingWaypoint) rightClickContextMenu(e);
        });
        trail.push(newPoly);

        trailUpdate = true;
        loadingTrail++;
        clearTimeout(waitToSave);
        if (editing !== "trail") {
          editorSwap();
        }

        if (isRally) {
          poiList.forEach((p) => {
            p.findClosestWaypopint(trailMarkers);
          });
        }

        try {
          const response = await getPath([
            latlngsToDataobject([prevLatLng, latlng]),
          ]);
          newPoly.setLatLngs(responseToLatlngs(response[0], trailResolution));
        } catch (err) {
          console.error("addWaypointAtGPS getPath failed:", err);
          showFailureTooltip("Wegfindung fehlgeschlagen");
        } finally {
          loadingTrail--;
        }

        if (poiList.length > 0) {
          poiList.forEach((p) => p.positionInTrail(trail));
          poiList.sort(compareTrailPosition);
          poiRelationtoDB(poiList);
        }

        scheduleTrailSave();
        map.panTo(latlng);
      }
    } catch (err) {
      console.log("addWaypointAtGPS error or cancelled", err);
    }
  }

  async function addPoiAtGPS() {
    try {
      const coords = await getUserGPSLocation();
      pendingPoiLocation = coords;
      titleModalMode = "poi";
      titleModalInitial = "Neue Sehenswürdigkeit";
      titleModalOpen = true;
    } catch (err) {
      console.log("addPoiAtGPS error", err);
    }
  }

  async function handleTitleModalSubmit(
    title: string,
    photoBase64?: string,
    photoName?: string,
  ) {
    titleModalOpen = false;

    if (titleModalMode === "trail") {
      trailTitle = title;
      scheduleTrailSave();
      return;
    }

    if (titleModalMode === "poi" && pendingPoiLocation) {
      const latlng = pendingPoiLocation;
      pendingPoiLocation = null;

      const newPoi = new pointOfInterest(map, latlng);
      newPoi.title = title;
      poiPositionUpdate = true;

      if (trail.length > 0) {
        newPoi.positionInTrail(trail);
        poiList.push(newPoi);
        poiList.sort(compareTrailPosition);
        heroPoi = poiList.findIndex((p) => p === newPoi);
        if (isRally) {
          newPoi.findClosestWaypopint(trailMarkers);
          newPoi.markerConnectionLine.addTo(map);
        }
      } else {
        poiList.push(newPoi);
        heroPoi = poiList.length - 1;
      }

      if (editing !== "poi") {
        editorSwap();
      }
      showPoiEditor = true;

      // First save Poi to database to gain the UUID
      await poiToDatabase(heroPoi, foreignPoiMode);

      // If photo was provided, upload it via imageToBlobstorage
      if (photoBase64 && photoName && heroPoi >= 0) {
        await imageToBlobstorage(photoBase64, photoName, heroPoi);
      }

      map.panTo(latlng);
    }
  }

  async function moveMarkerToGPS(targetIndex: number) {
    showClickMenu = false;
    if (
      !Number.isInteger(targetIndex) ||
      targetIndex < 0 ||
      targetIndex >= trailMarkers.length
    ) {
      console.log(
        "targetIndex has to be a whole number between 0 and trailMarkers.length - 1; " +
          targetIndex +
          " is not",
      );
      return;
    }
    try {
      const coords = await getUserGPSLocation();
      const latlng = new LatLng(coords.lat, coords.lng);
      trailMarkers[targetIndex].marker.setLatLng(latlng);
      await moveTrail(targetIndex);
      map.panTo(latlng);
    } catch (err) {
      console.error("moveMarkerToGPS failed:", err);
    }
  }

  async function insertMarkerAtGPS(targetIndex: number) {
    showClickMenu = false;
    if (
      !Number.isInteger(targetIndex) ||
      targetIndex < 0 ||
      targetIndex >= trailMarkers.length - 1
    ) {
      console.log(
        "targetIndex has to be a whole number between 0 and trailMarkers.length - 2; " +
          targetIndex +
          " is not",
      );
      return;
    }

    if (isRally) {
      poiList.forEach((p) => p.findClosestWaypopint(trailMarkers));
    }
    try {
      const coords = await getUserGPSLocation();
      const latlng = new LatLng(coords.lat, coords.lng);
      await insertWaypoint({ latlng } as any, targetIndex);
      map.panTo(latlng);
    } catch (err) {
      console.error("insertMarkerAtGPS failed:", err);
    }
  }
  //need to have the image in a main page variable so it doesnt vanish with the form
  async function handleCameraImage(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || rightClickTargetIndex < 0) return;

    try {
      await imageToBlobstorage(
        await fileToBase64(file),
        file.name,
        rightClickTargetIndex,
      );
    } finally {
    }
  }

  function poiCreator(latlng: LatLng) {
    if (waitToSave) {
      poiToDatabase(heroPoi, foreignPoiMode);
    }
    if (foreignPoiMode) {
      foreignModeSwap();
    }
    poiList.push(new pointOfInterest(map, latlng));
    poiPositionUpdate = true;
    if (trail.length > 0) {
      poiList[poiList.length - 1].positionInTrail(trail);
      const newPoi = poiList[poiList.length - 1];
      poiList.sort(compareTrailPosition);
      heroPoi = poiList.findIndex((p) => p === newPoi);
    } else {
      //position update needs to be true so the relation to the trail gets saved
      heroPoi = poiList.length - 1;
    }
    if (isRally) {
      poiList[heroPoi].findClosestWaypopint(trailMarkers);
      poiList[heroPoi].markerConnectionLine.addTo(map);
    }

    showPoiEditor = true;
    poiCreatorSwitch("off");

    poiToDatabase(heroPoi, foreignPoiMode);
  }

  function poiCreatorClick(e: LeafletMouseEvent) {
    poiCreator(e.latlng);
  }
  //function to switch the onpointerdown for creating a new poi
  function poiCreatorSwitch(onOff: "on" | "off") {
    //i turn of poi interactivity while creating a new poi because its not needet and to have a visual indicator
    if (onOff === "off") {
      map.off("click", poiCreatorClick);
      map.off("pointermove");
      poiCreatorMarker.removeFrom(map);
      map.getContainer().style.cursor = "all-scroll";
      creatingPoi = false;
      poiList.forEach((p, i) => {
        p.marker.setIcon(
          iconmaker({ color: colors.poi, size: sizes.poi, number: i + 1 }),
        );
        p.marker.on("click", () => heromaker(p));
        p.marker.on("contextmenu", (e) => rightClickContextMenu(e));
      });
      if (heroPoi >= 0) {
        poiList[heroPoi].marker.setIcon(
          iconmaker({
            color: colors.editing,
            size: sizes.poiHero,
            number: heroPoi + 1,
          }),
        );
        poiList[heroPoi].marker.dragging?.enable;
        poiList[heroPoi].marker.on("dragend", (e) => {
          poiList[heroPoi].lat = Number(e.target.getLatLng.lat);
          poiList[heroPoi].lng = Number(e.target.getLatLng.lng);
          if (trail.length > 0) {
            const id = poiList[heroPoi].id;
            poiList[heroPoi].positionInTrail(trail);
            poiList.sort(compareTrailPosition);
            heroPoi = poiList.findIndex((p) => p.id == id);
          }
        });
      }
    } else {
      if (selectingForeignPoiArea !== "off") {
        foreignPoiAreaSwitch("off");
      }
      map.on("click", poiCreatorClick);
      poiCreatorMarker.addTo(map);
      console.log(poiCreatorMarker.getLatLng());
      map.on("pointermove", (e) => moveCreatorMarker(e));
      map.getContainer().style.cursor = "crosshair";
      creatingPoi = true;
      if (heroPoi > -1) {
        poiList[heroPoi].marker.off("dragend").dragging?.disable();
      }

      poiList.forEach((p) => {
        p.marker.setIcon(
          iconmaker({ color: colors.inactivePoi, size: sizes.inactivePoi }),
        );
        p.marker.off("click").off("contextmenu");
      });
    }
  }

  function moveCreatorMarker(e: any) {
    if (!e.latlng) {
      console.log("needs a leaflet event");
      return;
    }
    poiCreatorMarker.setLatLng(e.latlng);
  }
  function heromaker(poi: pointOfInterest) {
    if (waitToSave) {
      poiToDatabase(heroPoi, foreignPoiMode);
    }
    showPoiEditor = true;
    if (foreignPoiMode) {
      if (heroPoi >= 0) {
        foreignPoi[heroPoi].marker
          .setIcon(iconmaker({ color: colors.poi, size: sizes.poi }))
          .off("dragend");
        foreignPoi[heroPoi].marker.dragging?.disable();
      }
      poi.marker.setIcon(
        iconmaker({
          color: colors.editing,
          size: sizes.poiHero,
        }),
      );
      heroPoi = foreignPoi.findIndex((p) => p === poi);
    } else {
      if (heroPoi >= 0) {
        //setting the old hero poi back to normal and saving if need be
        poiList[heroPoi].marker.setIcon(
          iconmaker({
            color: colors.poi,
            size: sizes.poi,
            number: heroPoi + 1,
          }),
        );
        poiList[heroPoi].marker.off("dragend").dragging?.disable();
        if (waitToSave) {
          poiToDatabase(heroPoi, foreignPoiMode);
        }
      }
      heroPoi = poiList.findIndex((p) => p === poi);
      poi.marker.setIcon(
        iconmaker({
          color: colors.editing,
          size: sizes.poiHero,
          number: heroPoi + 1,
        }),
      );
    }
    editorial =
      "Erstellt von " +
      poi.author +
      " am " +
      poi.created.toLocaleString() +
      " editiert von " +
      poi.editor +
      " am " +
      poi.edited.toLocaleString();
    const time = setTimeout(() => {
      poi.marker.dragging?.enable();
      clearTimeout(time);
    }, poiDraggingDelay);

    poi.marker.on("dragend", (e: LeafletEvent) => movePoi(e));
    map.panTo(poi.marker.getLatLng());
  }

  function foreignModeSwap() {
    if (waitToSave) {
      poiToDatabase(heroPoi, foreignPoiMode);
    }
    if (selectingForeignPoiArea !== "off") {
      foreignPoiAreaSwitch("off");
    }
    if (foreignPoiMode) {
      if (heroPoi > -1) {
        foreignPoi[heroPoi].marker
          .setIcon(
            iconmaker({
              color: colors.poi,
              size: sizes.poi,
            }),
          )
          .off("dragend")
          .dragging?.disable();
      }
      foreignPoi.forEach((p) => {
        p.marker.off("click").off("contextmenu").remove();
      });
      poiList.forEach((p, i) => {
        p.marker
          .setIcon(
            iconmaker({
              color: colors.poi,
              number: i + 1,
              size: 2,
            }),
          )
          .addEventListener("click", () => heromaker(p))
          .addEventListener("contextmenu", (e) => rightClickContextMenu(e));
      });
      foreignPoiMode = false;
    } else {
      if (heroPoi > -1) {
        poiList[heroPoi].marker.off("dragend").dragging?.disable();
      }
      foreignPoi.forEach((p) => {
        p.marker
          .addTo(map)
          .addEventListener("click", () => heromaker(p))
          .addEventListener("contextmenu", (e) => rightClickContextMenu(e));
      });
      poiList.forEach((p) => {
        p.marker
          .setIcon(
            iconmaker({
              color: colors.inactivePoi,
              size: 1.5,
            }),
          )
          .off("click")
          .off("contextmenu");
      });
      foreignPoiMode = true;
    }
    heroPoi = -1;
  }
  function addPoiToTrail() {
    if (!foreignPoiMode) {
      console.log("can only add foreign poi to trail");
      return;
    }

    foreignPoi[heroPoi].trailConnections.push({
      id: trailId,
      title: trailTitle,
    });
    foreignPoi[heroPoi].marker
      .setIcon(
        iconmaker({
          color: colors.inactivePoi,
          size: 1.5,
        }),
      )
      .off("click")
      .off("contextmenu")
      .off("dragend")
      .dragging?.disable();

    poiList.push(foreignPoi[heroPoi]);
    foreignPoi.splice(heroPoi, 1);
    poiList[poiList.length - 1].positionInTrail(trail);
    poiRelationtoDB([poiList[poiList.length - 1]]);
    poiList.sort(compareTrailPosition);
    heroPoi = -1;
  }

  function foreignPoiAreaSwitch(onOff: "on" | "off") {
    if (selectingForeignPoiArea == "area") {
      map.off("pointermove");
      map.off("click");
      foreignPoiLoadArea.remove();
    } else if (selectingForeignPoiArea == "click") {
      map.off("click");
    }
    if (onOff == "on") {
      selectingForeignPoiArea = "click";
      if (creatingPoi) {
        poiCreatorSwitch("off");
      }
      map.on("click", (e) => foreignPoiAreaFistClick(e));
    } else {
      selectingForeignPoiArea = "off";
    }
  }

  function foreignPoiAreaFistClick(firstClick: LeafletMouseEvent) {
    selectingForeignPoiArea = "area";
    foreignPoiLoadArea.setLatLngs([firstClick.latlng]).addTo(map);
    map.off("click");
    map.on("pointermove", (e) => outlineForeignPoiArea(e, firstClick.latlng));
    map.on("click", (e) => loadForeignPoiFromArea(e, firstClick.latlng));
  }

  function outlineForeignPoiArea(e: any, latlng: LatLng) {
    if (!e.latlng) {
      console.log("outlineForeignPoiArea needs a leaflet event");
      return;
    }
    if (!foreignPoiMode) {
      console.log("outlineForeignPoiArea needs foreignPoiMode to be true");
    }
    foreignPoiLoadArea.setLatLngs([
      latlng,
      { lat: latlng.lat, lng: e.latlng.lng },
      e.latlng,
      { lat: e.latlng.lat, lng: latlng.lng },
      latlng,
    ]);
  }

  async function loadForeignPoiFromArea(e: LeafletMouseEvent, latlng: LatLng) {
    if (!e.latlng) {
      console.log("loadForeignPoiFromArea needs a leaflet event");
      return;
    }
    foreignPoiAreaSwitch("off");
    try {
      const response = await loadForeignPoi([
        {
          north: Math.max(latlng.lat, e.latlng.lat),
          south: Math.min(latlng.lat, e.latlng.lat),
          east: Math.max(latlng.lng, e.latlng.lng),
          west: Math.min(latlng.lng, e.latlng.lng),
        },
      ]);

      if (!keepForeignPoi) {
        clearForeignPoi();
      }

      addForeignPoiData(response);
    } catch (err) {
      console.log("loadForeignPoiFromArea failed:", err);
      showFailureTooltip("Sehenswürdigkeiten konnten nicht geladen werden");
    }
  }

  function clearForeignPoi() {
    foreignPoi.forEach((poi) => {
      poi.marker.remove();
      poi.destroy();
    });
    foreignPoi = [];
  }

  function addForeignPoiData(
    response: Awaited<ReturnType<typeof loadForeignPoi>>,
  ) {
    response.forEach((poiData) => {
      if (
        poiData.latitude === null ||
        poiData.longitude === null ||
        poiList.some((poi) => poi.id === poiData.id) ||
        foreignPoi.some((poi) => poi.id === poiData.id)
      ) {
        return;
      }

      const poi = new pointOfInterest(map, {
        lat: poiData.latitude,
        lng: poiData.longitude,
      });
      poi.id = poiData.id;
      poi.title = poiData.title ?? "";
      poi.imageUrl = poiData.imageUrl ?? "";
      poi.description = poiData.description ?? "";
      poi.imageAlt = poiData.imageAlt ?? "";
      poi.author = poiData.author ?? "gelöschter User";
      poi.editor = poiData.editor ?? "gelöschter User";
      poi.created = poiData.created.getTime();
      poi.edited = (poiData.updated ?? poiData.created).getTime();
      poi.trailConnections = poiData.trailConnections;
      poi.marker
        .setIcon(iconmaker({ color: colors.poi, size: sizes.poi }))
        .addTo(map)
        .on("click", () => heromaker(poi))
        .on("contextmenu", (event) => rightClickContextMenu(event));
      foreignPoi.push(poi);
    });
  }

  async function poiNearTrail() {
    if (trail.length === 0) {
      showFailureTooltip("Kein Wanderweg zum Laden von Sehenswürdigkeiten");
      return;
    }

    const metersPerDegree = 111_320;
    const bounds = trail.flatMap((polyline) => {
      const lineBounds = polyline.getBounds();
      if (!lineBounds.isValid()) {
        return [];
      }

      const centerLatitude = lineBounds.getCenter().lat;
      const latitudeOffset = 50 / metersPerDegree;
      const longitudeOffset =
        50 /
        (metersPerDegree *
          Math.max(Math.cos((centerLatitude * Math.PI) / 180), Number.EPSILON));

      return [
        {
          north: Math.min(90, lineBounds.getNorth() + latitudeOffset),
          south: Math.max(-90, lineBounds.getSouth() - latitudeOffset),
          east: Math.min(180, lineBounds.getEast() + longitudeOffset),
          west: Math.max(-180, lineBounds.getWest() - longitudeOffset),
        },
      ];
    });

    if (bounds.length === 0) {
      showFailureTooltip(
        "Kein gültiger Wanderweg zum Laden von Sehenswürdigkeiten",
      );
      return;
    }

    try {
      const response = await loadForeignPoi(bounds);
      if (!keepForeignPoi) {
        clearForeignPoi();
      }
      addForeignPoiData(response);
    } catch (err) {
      console.log("poiNearTrail failed:", err);
      showFailureTooltip("Sehenswürdigkeiten konnten nicht geladen werden");
    }
  }

  function movePoi(e: LeafletEvent) {
    if (foreignPoiMode) {
      foreignPoi[heroPoi].lat = Number(e.target.getLatLng().lat);
      foreignPoi[heroPoi].lng = Number(e.target.getLatLng().lng);
    } else {
      poiList[heroPoi].lat = Number(e.target.getLatLng().lat);
      poiList[heroPoi].lng = Number(e.target.getLatLng().lng);

      if (trail.length > 0) {
        poiList[heroPoi].positionInTrail(trail);
        const id = poiList[heroPoi].id;
        poiList[heroPoi].positionInTrail(trail);
        poiList.sort(compareTrailPosition);
        heroPoi = poiList.findIndex((p) => p.id == id);
      }
      if (isRally) {
        poiList[heroPoi].findClosestWaypopint(trailMarkers);
      }
    }
    clearInterval(waitToSave);
    waitToSave = setTimeout(
      () => poiToDatabase(heroPoi, foreignPoiMode),
      timeToSave,
    );
  }
  //onpointerdown functions to add a new waypoint at the end of the trail and find the path to it
  async function trailMaker(e: LeafletMouseEvent) {
    //a marker and trail segment are addet in the switch function for display purposes, and deleted if the function is deactivated
    //onclick adding a new trail segment and marker locking the old ones in place
    trail.push(
      new Polyline(
        [trailMarkers[trailMarkers.length - 1].getLatLng(), e.latlng],
        { color: colors.buildTrail },
      ).addTo(map),
    );
    //same for the waypoint marker
    trailMarkers.push(wrapTrailMarker(new Marker(e.latlng).addTo(map)));
    trailMarkers[trailMarkers.length - 1].setIcon(
      iconmaker({ color: colors.editing, size: sizes.poiHero }),
    );
    if (trailMarkers.length > 2) {
      trailMarkers[trailMarkers.length - 2]
        .setLatLng(e.latlng)
        .setIcon(
          iconmaker({ color: colors.inactivePoi, size: sizes.inactivePoi }),
        );
    }

    if (trail.length > 1) {
      trailUpdate = true;
      let response;
      loadingTrail++;
      if (waitToSave) {
        clearTimeout(waitToSave);
      }
      const trailPosition = trail.length - 2;
      if (isRally) {
        poiList.forEach((p) => p.findClosestWaypopint(trailMarkers));
      }

      //api call for pathfinding the route
      try {
        response = await getPath([
          latlngsToDataobject([
            trailMarkers[trailPosition].getLatLng(),
            e.latlng,
          ]),
        ]);
      } catch (err) {
        console.log("trailMaker() failed to get a path:", err);
        showFailureTooltip("wegfindung fehlgeschlagen");
        loadingTrail--;
        return;
      }
      //checking if the marker is still in the same place
      if (
        trailMarkers.length > trailPosition + 1 &&
        e.latlng == trailMarkers[trailPosition + 1].marker.getLatLng()
      ) {
        //making the new piece of trail
        trail[trailPosition].setLatLngs(
          responseToLatlngs(response[0], trailResolution),
        );
        await populateTrailMarkerLocationInfo(trailMarkers[trailPosition + 1]);
      } // else discarding the response
      loadingTrail--;
      // we only need to initiate saving when all the loading is done, so only the last function to finish loading the trail starts the timeout
      if (loadingTrail == 0) {
        waitToSave = setTimeout(trailToDatabase, timeToSave);
      }
    }
  }

  //function to enable/disable the onpointerdown for the previous trailmaker
  function trailMakerSwitch(onOff: "on" | "off") {
    if (onOff === "off") {
      map.off("pointermove");
      map.getContainer().style.cursor = "all-scroll";
      map.off("click", trailMaker);
      makingTrail = false;
      // allow editing the trail while its not being made
      if (trailMarkers.length > 1) {
        //allow moving the trail by dragging markers and recoloring to indicate that
        trailMarkers.forEach((m) => {
          m
            .on("dragend", () => moveTrail(trailMarkers.indexOf(m)))
            .setIcon(
              iconmaker({
                color: colors.movableMarker,
                size: sizes.trailMarker,
              }),
            )
            .dragging?.enable();
        });
        trailMarkers[trailMarkers.length - 2].setIcon(
          iconmaker({ color: colors.trailEnd, size: sizes.trailMarker }),
        );
        trailMarkers[0].setIcon(
          iconmaker({ color: colors.trailStart, size: sizes.trailMarker }),
        );
        //removing the piece of traail that was only there for display purposes
        trail[trail.length - 1].removeFrom(map).remove();
        trail[trail.length - 1] = null as any;
        trail.pop();
      }
      //removing the marker that was only there for display purposes
      trailMarkers[trailMarkers.length - 1].removeFrom(map).remove();
      trailMarkers[trailMarkers.length - 1] = null as any;
      trailMarkers.pop();
      //menus for adding and deleting markers
      trailMarkers.forEach((m) =>
        m.on("contextmenu", (e) => rightClickContextMenu(e)),
      );

      trail.forEach((p) =>
        p
          .on("contextmenu", (e) => rightClickContextMenu(e))
          .setStyle({
            color: colors.path,
            weight: sizes.clickableTrail,
          }),
      );
    } else {
      map.getContainer().style.cursor = "crosshair";
      map.on("click", trailMaker);

      makingTrail = true;
      //disallow editing the trail while it's being made.
      if (trailMarkers.length > 1) {
        //the last marker should remain draggable, all others are held in place
        for (let i = 0; i < trailMarkers.length - 1; i++) {
          trailMarkers[i].dragging?.disable();
          trailMarkers[i]
            .off("dragend")
            .setIcon(iconmaker({ color: colors.buildTrail, size: 1 }));
        }
        trailMarkers[trailMarkers.length - 1].setIcon(
          iconmaker({ color: colors.editing, size: sizes.activeTrailend }),
        );
        trailMarkers[0].setIcon(
          iconmaker({ color: colors.trailStart, size: sizes.trailMarker }),
        );
      }
      trail.forEach((p) =>
        p.off("contextmenu").setStyle({
          color: colors.buildTrail,
          weight: sizes.buildTrail,
        }),
      );

      const initialLatlng =
        trailMarkers.length > 0
          ? trailMarkers[trailMarkers.length - 1].getLatLng()
          : map.getCenter();
      trailMarkers.forEach((m) => m.off("contextmenu"));
      //adding a trail segment already for visuial purposes
      if (trailMarkers.length > 0) {
        trail.push(
          new Polyline(
            [trailMarkers[trailMarkers.length - 1].getLatLng(), initialLatlng],
            { color: colors.buildTrail },
          ).addTo(map),
        );
      }

      //addying a marker already for visuial purposes
      trailMarkers.push(wrapTrailMarker(new Marker(initialLatlng).addTo(map)));

      if (trailMarkers.length == 1) {
        trailMarkers[0].setIcon(
          iconmaker({ color: colors.trailStart, size: sizes.poiHero }),
        );
      } else {
        trailMarkers[trailMarkers.length - 1].setIcon(
          iconmaker({ color: colors.editing, size: sizes.poiHero }),
        );
      }
      // Creating a straight line as filler while loading and to save the position in the array

      map.on("pointermove", (e) => trailMakingMover(e));
    }
  }
  //finction to move the last rail segment and waypoint marker while adding to the trail
  function trailMakingMover(e: any) {
    if (!e.latlng) {
      console.log("needs a leaflet event");
      return;
    }
    trailMarkers[trailMarkers.length - 1].setLatLng(e.latlng);
    if (trail.length > 0) {
      trail[trail.length - 1].setLatLngs([
        trailMarkers[trailMarkers.length - 2].getLatLng(),
        e.latlng,
      ]);
    }
  }

  //function to move the trail by dragging markers, input is the number of the marker and the surrounding markers in the array
  async function moveTrail(current: number) {
    if (
      !Number.isInteger(current) ||
      current < 0 ||
      current >= trailMarkers.length
    ) {
      console.log(
        "current has to be a whole number between 0 and trailMarkers.length - 1; " +
          current +
          " is not",
      );
      return;
    }
    if (trail.length == 0) return;
    trailUpdate = true;

    clearTimeout(waitToSave);
    let next = current + 1;
    let previous = current - 1;
    loadingTrail++;

    if (isRally) {
      poiList.forEach((p) => p.findClosestWaypopint(trailMarkers));
    }

    if (previous < 0) {
      //change 1 path if the start of the trail is moved and there is no previous marker
      //getting the latlngs for comparison and sending
      const curLatlng = trailMarkers[current].getLatLng();
      const nextLatlng = trailMarkers[next].getLatLng();
      const previousTrailLatlngs = trail[current].getLatLngs() as LatLng[];
      //building a straight line until the trail is loaded
      trail[current].setLatLngs([curLatlng, nextLatlng]);
      //turn markers black and make them unmovable while processing
      let response;
      try {
        response = await getPath([
          latlngsToDataobject([curLatlng, nextLatlng]),
        ]);
      } catch (err) {
        console.log("moveTrail() failed to get a path", err);
        showFailureTooltip("wegfindung fehlgeschlagen");
        trail[current].setLatLngs(previousTrailLatlngs);
        trailMarkers[current].setLatLng(previousTrailLatlngs[0]);
        loadingTrail--;
        if (isRally) {
          poiList.forEach((p) => {
            p.findClosestWaypopint(trailMarkers);
          });
        }
        return;
      }
      //check if markers have been moved while we waited
      if (
        trailMarkers.length > 1 &&
        curLatlng == trailMarkers[current].getLatLng() &&
        nextLatlng == trailMarkers[next].getLatLng()
      ) {
        // turn coordinates into latlngs and the changed part of the trail
        trail[0].setLatLngs(responseToLatlngs(response[0], trailResolution));
        await populateTrailMarkerLocationInfo(trailMarkers[current]);
      } // else discard the response
    } else if (next >= trailMarkers.length) {
      //change one path if the end of the trail is moved and the next marker is after the end of the array
      //save the location now in case the trail is built further
      const preLatlng = trailMarkers[previous].getLatLng();
      const curLatlng = trailMarkers[current].getLatLng();
      const previousTrailLatlngs = trail[previous].getLatLngs() as LatLng[];

      trail[previous].setLatLngs([preLatlng, curLatlng]);

      let response;

      try {
        response = await getPath([latlngsToDataobject([preLatlng, curLatlng])]);
      } catch (err) {
        console.log("moveTrail() failed to get a path", err);
        showFailureTooltip("wegfindung fehlgeschlagen");
        trail[previous].setLatLngs(previousTrailLatlngs);
        trailMarkers[current].setLatLng(
          previousTrailLatlngs[previousTrailLatlngs.length - 1],
        );
        loadingTrail--;
        if (isRally) {
          poiList.forEach((p) => {
            p.findClosestWaypopint(trailMarkers);
          });
        }
        return;
      }
      //checking if markers have been moved while loading
      if (
        trailMarkers.length > current &&
        curLatlng == trailMarkers[current].getLatLng() &&
        preLatlng == trailMarkers[previous].getLatLng()
      ) {
        // turn coordinates into latlngs and the changed part of the trail
        trail[previous].setLatLngs(
          responseToLatlngs(response[0], trailResolution),
        );
        await populateTrailMarkerLocationInfo(trailMarkers[current]);
      } //else discard the response
    } else {
      //moving a marker in the middle of the trail and finding the 2 path around it
      const preLatlng = trailMarkers[previous].getLatLng();
      const curLatlng = trailMarkers[current].getLatLng();
      const nextLatlng = trailMarkers[next].getLatLng();
      const previousTrailLatlngs = trail[previous].getLatLngs() as LatLng[];
      const currentTrailLatlngs = trail[current].getLatLngs() as LatLng[];
      //get 2 paths around the marker when a marker in the middle is moved
      trail[previous].setLatLngs([preLatlng, curLatlng]);
      trail[current].setLatLngs([curLatlng, nextLatlng]);
      // since mapbox only returns 1 array for any number of coordinates and there isn't a way in the api to mark where
      let response;
      try {
        response = await getPath([
          latlngsToDataobject([preLatlng, curLatlng]),
          latlngsToDataobject([curLatlng, nextLatlng]),
        ]);
      } catch (err) {
        console.log("moveTrail() failed to get a path" + err);
        showFailureTooltip("wegfindung fehlgeschlagen");
        trail[previous].setLatLngs(previousTrailLatlngs);
        trail[current].setLatLngs(currentTrailLatlngs);
        trailMarkers[current].setLatLng(
          previousTrailLatlngs[previousTrailLatlngs.length - 1],
        );
        loadingTrail--;
        if (isRally) {
          poiList.forEach((p) => {
            p.findClosestWaypopint(trailMarkers);
          });
        }
        return;
      }

      // checking if markers have been moved while loading
      if (
        trailMarkers.length > current &&
        curLatlng == trailMarkers[current].getLatLng() &&
        preLatlng == trailMarkers[previous].getLatLng()
      ) {
        trail[previous].setLatLngs(
          responseToLatlngs(response[0], trailResolution),
        );
        await populateTrailMarkerLocationInfo(trailMarkers[current]);
      }
      if (
        trailMarkers.length > next &&
        curLatlng == trailMarkers[current].getLatLng() &&
        nextLatlng == trailMarkers[next].getLatLng()
      ) {
        trail[current].setLatLngs(
          responseToLatlngs(response[1], trailResolution),
        );
        await populateTrailMarkerLocationInfo(trailMarkers[current]);
      } // else discarding responses
    }
    loadingTrail--;
    // we only need to initiate saving when all the loading is done, so only the last function to finish loading the trail starts the timeout
    if (loadingTrail == 0) {
      waitToSave = setTimeout(trailToDatabase, timeToSave);
    }
  }

  function deleteTrailend() {
    trailUpdate = true;

    clearTimeout(waitToSave);

    // making sure all the related dom elements, event listeners and any object references are gone
    trailMarkers[trailMarkers.length - 1].off("dragend").off("contextmenu");
    trailMarkers[trailMarkers.length - 1].remove();
    trailMarkers[trailMarkers.length - 1] = null as any;
    trailMarkers.pop();
    if (trailMarkers.length > 1) {
      //enabling all the properties of the end marker on the previous one unless there is only one left
      if (makingTrail) {
        trailMarkers[trailMarkers.length - 1]
          .setIcon(
            iconmaker({ color: colors.editing, size: sizes.activeTrailend }),
          )
          .on("dragend", (e) => {
            moveTrail(trailMarkers.length - 1);
          })
          .dragging?.enable();
      } else {
        trailMarkers[trailMarkers.length - 1].setIcon(
          iconmaker({ color: colors.trailEnd, size: sizes.trailMarker }),
        );
      }
    } else if (trailMarkers.length == 1) {
      //if there is only 1 marker we cant trigger moving trail because there is none.
      trailMarkers[0].dragging?.enable();
      trailMarkers[0].off("dragend");
    }
    if (isRally) {
      poiList.forEach((p) => {
        if (p.connectedMarker == trailMarkers.length - 1) {
          p.findClosestWaypopint(trailMarkers);
        }
      });
    }

    if (trail.length > 0) {
      // making sure all the related dom elements, event listeners and any object references are gone
      trail[trail.length - 1].off("contextmenu");
      trail[trail.length - 1].removeFrom(map);
      trail[trail.length - 1] = null as any;
      trail.pop();
    }
    if (loadingTrail == 0) {
      waitToSave = setTimeout(trailToDatabase, timeToSave);
    }
  }
  //functtion to delete a waypoint marker from the trail
  async function deleteWaypoint(rightClickTargetIndex: number) {
    if (
      !Number.isInteger(rightClickTargetIndex) ||
      rightClickTargetIndex < 0 ||
      rightClickTargetIndex >= trailMarkers.length
    ) {
      console.log(
        "rightClickTargetIndex has to be a whole number between 0 and trailMarkers.length - 1; " +
          rightClickTargetIndex +
          " is not",
      );
      return;
    }
    trailUpdate = true;
    loadingTrail++;
    clearTimeout(waitToSave);

    if (rightClickTargetIndex == trailMarkers.length - 1) {
      deleteTrailend();
    } else if (rightClickTargetIndex == 0) {
      // making sure everything is gone properly
      trailMarkers[rightClickTargetIndex]
        .off("dragend")
        .off("contextmenu")
        .remove();
      trail[rightClickTargetIndex].off("contextmenu").remove();
      trailMarkers[rightClickTargetIndex] = null as any;
      trail[rightClickTargetIndex] = null as any;
      trailMarkers.shift();
      trail.shift();
      trailMarkers[0].setIcon(
        iconmaker({ color: colors.trailStart, size: sizes.trailMarker }),
      );
      if (isRally) {
        poiList.forEach((p) => {
          if (p.connectedMarker == rightClickTargetIndex) {
            p.findClosestWaypopint(trailMarkers);
          } else if (p.connectedMarker > rightClickTargetIndex) {
            p.connectedMarker--;
          }
        });
      }
    } else {
      const changedTrailLatlngs = trail[
        rightClickTargetIndex - 1
      ].getLatLngs() as LatLng[];
      trailMarkers[rightClickTargetIndex].remove();
      trail[rightClickTargetIndex].remove();

      // filling in the trail between the 2 markers around the removed one, which are now connected
      const startLatlng = trailMarkers[rightClickTargetIndex - 1].getLatLng();
      const endLatlng = trailMarkers[rightClickTargetIndex + 1].getLatLng();
      //building a straight line until the trail is loaded
      trail[rightClickTargetIndex - 1].setLatLngs([startLatlng, endLatlng]);

      let response;
      if (isRally) {
        poiList.forEach((p) => {
          if (p.connectedMarker == rightClickTargetIndex) {
            p.findClosestWaypopint(trailMarkers);
          } else if (p.connectedMarker > rightClickTargetIndex) {
            p.connectedMarker--;
          }
        });
      }
      try {
        response = await getPath([
          latlngsToDataobject([startLatlng, endLatlng]),
        ]);
      } catch (err) {
        console.log("deleteWaypoint() failed to get a path", err);
        showFailureTooltip("wegfindung fehlgeschlagen");
        trail[rightClickTargetIndex - 1].setLatLngs(changedTrailLatlngs);
        trailMarkers[rightClickTargetIndex].addTo(map);
        trail[rightClickTargetIndex].addTo(map);
        loadingTrail--;
        if (isRally) {
          poiList.forEach((p) => {
            p.findClosestWaypopint(trailMarkers);
          });
        }
        return;
      }
      trailMarkers[rightClickTargetIndex].off("dragend").off("contextmenu");
      trail[rightClickTargetIndex].off("contextmenu");
      trailMarkers[rightClickTargetIndex] = null as any;
      trail[rightClickTargetIndex] = null as any;
      trailMarkers.splice(rightClickTargetIndex, 1);
      trail.splice(rightClickTargetIndex, 1);
      if (
        //checking if a marker was moved while loading
        startLatlng == trailMarkers[rightClickTargetIndex - 1].getLatLng() &&
        endLatlng == trailMarkers[rightClickTargetIndex].getLatLng()
      ) {
        trail[rightClickTargetIndex - 1].setLatLngs(
          responseToLatlngs(response[0], trailResolution),
        );
      } //else discarding the response
    }
    loadingTrail--;
    // we only need to initiate saving when all the loading is done, so only the last function to finish loading the trail starts the timeout
    if (loadingTrail == 0) {
      waitToSave = setTimeout(trailToDatabase, timeToSave);
    }
  }
  //function to switch on the onpointerdown to add a trailmarker into the trail between 2 others and all related graphical indicators
  function insertSwitch(onOff: "on" | "off") {
    if (onOff === "off") {
      map.off("click");
      insertTrail.removeFrom(map);
      map.off("pointermove");
      map.getContainer().style.cursor = "all-scroll";
      insertingWaypoint = false;
      trail[rightClickTargetIndex].setStyle({ color: colors.path });
      //getting start and end markers their respective colors if they were changed
      if (rightClickTargetIndex == 0) {
        trailMarkers[rightClickTargetIndex].setIcon(
          iconmaker({ color: colors.trailStart, size: sizes.trailMarker }),
        );
      } else {
        trailMarkers[rightClickTargetIndex].setIcon(
          iconmaker({ color: colors.movableMarker, size: sizes.trailMarker }),
        );
      }
      if (rightClickTargetIndex + 1 == trailMarkers.length - 1) {
        trailMarkers[rightClickTargetIndex + 1].setIcon(
          iconmaker({ color: colors.trailEnd, size: sizes.trailMarker }),
        );
      } else {
        trailMarkers[rightClickTargetIndex + 1].setIcon(
          iconmaker({ color: colors.movableMarker, size: sizes.trailMarker }),
        );
      }
      trailMarkers.forEach((m) => {
        m.dragging?.enable;
        m.on("dragend", () => moveTrail(trailMarkers.indexOf(m)));
        m.on("contextmenu", (e) => rightClickContextMenu(e));
      });
      trail.forEach((t) =>
        t.on("contextmenu", (e) => rightClickContextMenu(e)),
      );
    } else {
      map.on("click", (e) => insertWaypoint(e, rightClickTargetIndex));
      const startLatlng = trailMarkers[rightClickTargetIndex].getLatLng();
      const endLatlng = trailMarkers[rightClickTargetIndex + 1].getLatLng();
      //displaying some polylines to visualize
      insertTrail.addTo(map).setLatLngs([startLatlng, endLatlng]);
      map.on("pointermove", (e) => moveInsertTrail(e, startLatlng, endLatlng));
      map.getContainer().style.cursor = "crosshair";
      insertingWaypoint = true;
      //coloring the trail and markers to indicate where the new marker will be placed
      trail[rightClickTargetIndex].setStyle({ color: colors.editing });
      trailMarkers[rightClickTargetIndex].setIcon(
        iconmaker({ color: colors.editing, size: sizes.trailMarker }),
      );
      trailMarkers[rightClickTargetIndex + 1].setIcon(
        iconmaker({ color: colors.editing, size: sizes.trailMarker }),
      );
      trailMarkers.forEach((m) => {
        m.dragging?.disable();
        m.off("dragend");
        m.off("contextmenu");
      });
      trail.forEach((t) => t.off("contextmenu"));
    }
  }

  function moveInsertTrail(e: any, start: LatLng, end: LatLng) {
    if (!e.latlng) {
      console.log("needs a leaflet event");
      return;
    }
    insertTrail.setLatLngs([start, e.latlng, end]);
  }

  async function insertWaypoint(
    event: LeafletMouseEvent,
    rightClickTargetIndex: number,
  ) {
    if (
      !Number.isInteger(rightClickTargetIndex) ||
      rightClickTargetIndex < 0 ||
      rightClickTargetIndex >= trail.length
    ) {
      console.log(
        "rightClickTargetIndex has to be a whole number between 0 and trail.length - 1; " +
          rightClickTargetIndex +
          " is not",
      );
      return;
    }
    trailUpdate = true;
    loadingTrail++;
    clearTimeout(waitToSave);
    insertSwitch("off");
    const oldLatlngs = trail[rightClickTargetIndex].getLatLngs() as LatLng[];
    //insert new marker and give it all the funcionality
    trailMarkers.splice(
      rightClickTargetIndex + 1,
      0,
      wrapTrailMarker(new Marker(event.latlng, { draggable: true })),
    );
    trailMarkers[rightClickTargetIndex + 1]
      .on("dragend", (e) => {
        moveTrail(rightClickTargetIndex + 1);
      })
      .on("contextmenu", (e) => rightClickContextMenu(e))
      .setIcon(
        iconmaker({ color: colors.movableMarker, size: sizes.trailMarker }),
      )
      .addTo(map);
    //save all the latlngs in case markers are moved during loading
    const startLatlng = trailMarkers[rightClickTargetIndex].getLatLng();
    const midLatlng = event.latlng;
    const endLatlng = trailMarkers[rightClickTargetIndex + 2].getLatLng();
    //changing one and adding another preliminary straight line
    trail[rightClickTargetIndex].setLatLngs([startLatlng, midLatlng]);
    trail.splice(
      rightClickTargetIndex + 1,
      0,
      new Polyline([midLatlng, endLatlng], {
        color: colors.path,
        weight: sizes.clickableTrail,
      }),
    );
    trail[rightClickTargetIndex + 1]
      .on("contextmenu", (e) => rightClickContextMenu(e))
      .addTo(map);

    if (isRally) {
      poiList.forEach((p) => {
        p.findClosestWaypopint(trailMarkers);
      });
    }
    //getting the path in 2 parts
    let part1;
    let part2;
    try {
      [part1, part2] = await getPath([
        latlngsToDataobject([startLatlng, midLatlng]),
        latlngsToDataobject([midLatlng, endLatlng]),
      ]);
    } catch (err) {
      console.log("insertWaypoint() failed to get a path", err);
      showFailureTooltip("wegfindung fehlgeschlagen");
      trail[rightClickTargetIndex].setLatLngs(oldLatlngs);
      trail[rightClickTargetIndex + 1].off("contextmenu").remove();
      trail[rightClickTargetIndex + 1] = null as any;
      trail.splice(rightClickTargetIndex + 1, 1);
      trailMarkers[rightClickTargetIndex + 1]
        .off("dragend")
        .off("contextmenu")
        .remove();
      trailMarkers[rightClickTargetIndex + 1] = null as any;
      trailMarkers.splice(rightClickTargetIndex + 1, 1);
      loadingTrail--;
      if (isRally) {
        poiList.forEach((p) => {
          p.findClosestWaypopint(trailMarkers);
        });
      }
      return;
    }
    //checking if markers are still in the same place
    if (
      startLatlng == trailMarkers[rightClickTargetIndex].getLatLng() &&
      midLatlng == trailMarkers[rightClickTargetIndex + 1].getLatLng()
    ) {
      trail[rightClickTargetIndex].setLatLngs(
        responseToLatlngs(part1, trailResolution),
      );
    }
    if (
      endLatlng == trailMarkers[rightClickTargetIndex + 2].getLatLng() &&
      midLatlng == trailMarkers[rightClickTargetIndex + 1].getLatLng()
    ) {
      trail[rightClickTargetIndex + 1].setLatLngs(
        responseToLatlngs(part2, trailResolution),
      );
      await populateTrailMarkerLocationInfo(
        trailMarkers[rightClickTargetIndex + 1],
      );
    } //else discarding the response
    loadingTrail--;
    // we only need to initiate saving when all the loading is done, so only the last function to finish loading the trail starts the timeout
    if (loadingTrail == 0) {
      waitToSave = setTimeout(trailToDatabase, timeToSave);
    }
  }

  function newTrail() {
    //turning off editing processes that might have been running from editing the previous trail
    if (insertingWaypoint) {
      insertSwitch("off");
    }
    if (makingTrail) {
      trailMakerSwitch("off");
    }
    if (validateDirectionMarkerVisible) {
      validateDirectionMarker.remove();
      validationNextMarker.remove();
      validationPreviousMarker.remove();
      validateDirectionMarkerVisible = false;
      directionValidationMessage = "";
    }
    //deleting old stuff
    trail.forEach((t) => {
      t.off("contextmenu");
      t.remove();
      t = null as any;
    });
    trail = [];
    trailMarkers.forEach((m) => {
      m.off("contextmenu");
      m.off("dragend");
      m.remove();
      m = null as any;
    });
    trailMarkers = [];
    trailTitle = "";
    trailDescription = "";
    published = false;
    isRally = false;
    isPublishedRally = false;
    trailId = "";

    poiList.forEach((p) => {
      p.destroy();
      p = null as any;
    });
    poiList = [];
    //switch on the trailMaker bacause user will want to buildthe new trail
  }

  //function to prepare data and save the
  function prepareTrailData() {
    let trailCoordinates: { lat: number; lng: number }[][] = [];
    let districts: TrailMarkerMetadata[] = [];
    let length = 0;
    let bounds: LatLngBounds;
    let startLat = 0;
    let startLng = 0;
    let endLat = 0;
    let endLng = 0;
    let waypoints: [number, number][] = [];
    if (trailUpdate && trail.length != 0) {
      districts = trailMarkers.map((marker) => ({
        city: marker.city,
        borough: marker.borough,
        suburb: marker.suburb,
      }));
      let latlngs: LatLng[];
      bounds = trail[0].getBounds();
      trail.forEach((t) => {
        bounds.extend(t.getBounds());
        latlngs = t.getLatLngs() as LatLng[];
        trailCoordinates.push(latlngsToDataobject(latlngs));
        for (let i = 0; i < latlngs.length - 2; i++) {
          length += latlngs[i].distanceTo(latlngs[i + 1]);
        }
      });
      startLat = (trail[0].getLatLngs() as LatLng[])[0].lat as number;
      startLng = (trail[0].getLatLngs() as LatLng[])[0].lng as number;
      endLat = (trail[trail.length - 1].getLatLngs() as LatLng[])[
        (trail[trail.length - 1].getLatLngs() as LatLng[]).length - 1
      ].lat as number;
      endLng = (trail[trail.length - 1].getLatLngs() as LatLng[])[
        (trail[trail.length - 1].getLatLngs() as LatLng[]).length - 1
      ].lng as number;
      trailMarkers.forEach((m) => {
        waypoints.push([
          m.getLatLng().lat as number,
          m.getLatLng().lng as number,
        ]);
      });
    } else {
      bounds = map.getBounds();
    }
    return {
      swBoundLat: bounds.getSouthWest().lat as number,
      swBoundLng: bounds.getSouthWest().lng as number,
      neBoundLat: bounds.getNorthEast().lat as number,
      neBoundLng: bounds.getNorthEast().lng as number,
      startLat: startLat,
      startLng: startLng,
      endLat: endLat,
      endLng: endLng,
      trail: trailCoordinates,
      title: trailTitle,
      description: trailDescription,
      id: trailId,
      trailUpdate: trailUpdate,
      length: length,
      published: published,
      isRally: isRally,
      isPublishedRally: isPublishedRally,
      waypoints,
      districts,
    };
  }
  //function to save the trail in the database and update the list of trails if the title was changed or a new trail was created
  //aslo will update the position of the pois in the list if the trail was updated and saving updated relation data
  async function trailToDatabase(
    trailData: ReturnType<typeof prepareTrailData> = prepareTrailData(),
  ) {
    //setting wait to save to null allows to check if we have pending changes
    clearInterval(waitToSave);
    waitToSave = null as any;
    if (trailTitle == "") {
      if (trail.length > 0 || trailDescription != "") {
        showFailureTooltip("Zum Speichern Namen eintragen");
      }
      return;
    }
    loadingTrail++;
    //if the trail was updated we need to ensure the position of the pois is still correct

    let response;
    try {
      response = await saveTrail(trailData);
    } catch (err) {
      console.log("trailToDatabase() failed to save the trail:" + err);
      showFailureTooltip("Speichern gescheitert");
      loadingTrail--;
      return;
    }

    //if the trail was new the database will respond by sending back the assigned uuid
    if (response.result) {
      trailId = response.result[0].id;
      let i = 0;
      //placing the trail into its location in the dropdown list according to the title
      while (i < listofTrails.length && listofTrails[i].title < trailTitle) {
        i++;
      }
      listofTrails.splice(i, 0, {
        id: trailId,
        title: trailTitle,
        author: response.author,
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        published: published,
        publishedRalley: isPublishedRally,
        isRalley: isRally,
      });
    } else {
      //updating the position in the list if the title was changed
      let index = listofTrails.findIndex((t) => t.id == trailData.id);

      if (listofTrails[index].title != trailData.title) {
        const existingTrail = {
          ...listofTrails[index],
          published: published,
          publishedRalley: isPublishedRally,
          isRalley: isRally,
          updated: new Date().toISOString(),
          title: trailData.title,
        };
        listofTrails.splice(index, 1);
        let i = 0;
        while (
          i < listofTrails.length &&
          listofTrails[i].title < trailData.title
        ) {
          i++;
        }

        listofTrails.splice(i, 0, existingTrail);
      } else {
        listofTrails[index].published = published;
        listofTrails[index].publishedRalley = isPublishedRally;
        listofTrails[index].isRalley = isRally;
        listofTrails[index].updated = new Date().toISOString();
      }
    }
    if (trailData.trailUpdate && poiList.length > 0) {
      poiList.forEach((p) => {
        p.positionInTrail(trail);
      });
      poiList.sort(compareTrailPosition);
      if (isRally) {
        waypointTooFar = [];
        poiList.forEach((p) => {
          if (p.findClosestWaypopint(trailMarkers) > 50) {
            waypointTooFar.push(p.title);
          }
        });
      }
      poiRelationtoDB(poiList);
    }
    directionValidationHandler(response.validationResult);
    trailUpdate = false;
    loadingTrail--;
  }

  function directionValidationHandler({
    coordinates,
    validated,
    forward,
    previous,
    next,
  }: {
    coordinates: [number, number];
    validated: boolean;
    forward: boolean;
    previous?: [number, number];
    next?: [number, number];
  }) {
    if (validated) {
      if (validateDirectionMarkerVisible) {
        validateDirectionMarker.remove();
        validationNextMarker.remove();
        validationPreviousMarker.remove();
        validateDirectionMarkerVisible = false;
        directionValidationMessage = "";
      }
    } else {
      if (forward) {
        directionValidationMessage =
          "Wegbeschreibung konnte nicht validiert werden, bitte Wegpunkte in der nähe prüfen (zentrieren)";
      } else {
        directionValidationMessage =
          "Umgekehrte Wegbeschreibung konnte nicht validiert werden, bitte Wegpunkte hinzufügen (zentrieren)";
      }
      validateDirectionMarker
        .setLatLng({ lat: coordinates[1], lng: coordinates[0] })
        .addTo(map);
      if (previous) {
        validationPreviousMarker
          .setLatLng({ lat: previous[1], lng: previous[0] })
          .addTo(map);
      }
      if (next) {
        validationNextMarker
          .setLatLng({ lat: next[1], lng: next[0] })
          .addTo(map);
      }
      validateDirectionMarkerVisible = true;
    }
  }

  function goToDirectionValidationMarker() {
    map.setView(
      validateDirectionMarker.getLatLng(),
      Math.max(map.getZoom(), 17),
    );
  }

  //function to load a trail from the database
  async function trailFromDB(id: string) {
    //turning off editing processes that might have been running from editing the previous trail
    if (makingTrail) {
      trailMakerSwitch("off");
    }
    if (insertingWaypoint) {
      insertSwitch("off");
    }
    if (validateDirectionMarkerVisible) {
      validateDirectionMarker.remove();
      validationNextMarker.remove();
      validationPreviousMarker.remove();
      validateDirectionMarkerVisible = false;
      directionValidationMessage = "";
    }
    loadTrailQuery = false;
    loadingTrail++;

    let result;

    try {
      result = await getTrail(id);
    } catch (err) {
      console.log(err);
    }
    if (result) {
      trailId = result[0].id;
      trailTitle = result[0].title;
      trailDescription = result[0].description;
      published = result[0].published;
      isRally = result[0].isRalley;
      isPublishedRally = result[0].publishedRalley;
      primaryPoi = result[0].primaryPoi ? result[0].primaryPoi : "";
      //deleting the previous trail and markers
      trail.forEach((t) => {
        t.off("contextmenu");
        t.remove();
        t = null as any;
      });
      trail = [];
      trailMarkers.forEach((m) => {
        m.off("contextmenu");
        m.off("dragend");
        m.remove();
        m = null as any;
      });
      trailMarkers = [];
      //filling in the data of the new trail if there was any
      if (result[0].trail) {
        const coordinates = result[0].trail as {
          lat: number;
          lng: number;
        }[][];
        const districts = Array.isArray(result[0].districts)
          ? (result[0].districts as TrailMarkerMetadata[])
          : [];
        coordinates.forEach((t) => {
          const marker = wrapTrailMarker(new Marker(t[0], { draggable: true }));
          Object.assign(marker, districts[trailMarkers.length]);
          trailMarkers.push(marker);
          trail.push(new Polyline(t));
        });
        const endMarker = wrapTrailMarker(
          new Marker(
            //selecting the last element of the lest element in [][] is a nightmare
            coordinates[coordinates.length - 1][
              coordinates[coordinates.length - 1].length - 1
            ],
            { draggable: true },
          ),
        );
        Object.assign(endMarker, districts[trailMarkers.length]);
        trailMarkers.push(endMarker);
        trail.forEach((t) => {
          t.addTo(map);
          t.on("contextmenu", (e) => rightClickContextMenu(e));
        });
        trailMarkers.forEach((m) => {
          m.addTo(map);
          m.on("contextmenu", (e) => rightClickContextMenu(e));
          m.on("dragend", () => moveTrail(trailMarkers.indexOf(m)));
          m.setIcon(
            iconmaker({ color: colors.movableMarker, size: sizes.trailMarker }),
          );
        });
        trailMarkers[0].setIcon(
          iconmaker({ color: colors.trailStart, size: sizes.trailMarker }),
        );
        trailMarkers[trailMarkers.length - 1].setIcon(
          iconmaker({ color: colors.trailEnd, size: sizes.trailMarker }),
        );
        //caluclating the map bounds and placing the map
        let mapBounds = trail[0].getBounds();
        trail.forEach((t) => mapBounds.extend(t.getBounds()));
        map.fitBounds(mapBounds);
      }
      const author = result[0].author ? result[0].author : "gelöschter User";
      const editor = result[0].editor ? result[0].editor : "gelöschter User";
      trailEditorial =
        "erstellt: " +
        result[0].created.toLocaleString() +
        " von " +
        author +
        "    zulezt bearbeited: " +
        result[0].updated?.toLocaleString() +
        " von " +
        editor +
        " Länge: " +
        Math.round(Number(result[0].length) / 100) / 10 +
        "km";
      editorial = trailEditorial;
    }
    let pois;
    try {
      pois = await getTrailPois(id);
    } catch (err) {
      console.log(err);
    }

    //removing the old pois so the new ones can get filled in
    heroPoi = -1;
    poiList.forEach((p) => {
      p.destroy();
      p = null as any;
    });
    poiList = [];
    if (pois && pois.length > 0) {
      pois.forEach((p) => {
        if (p.id === null || p.lat === null || p.lng === null) {
          console.warn("Skipping trail POI without an id or coordinates", p.id);
          return;
        }

        const poi = new pointOfInterest(map, { lat: p.lat, lng: p.lng }, p.id);
        poi.title = p.title ?? "";
        poi.imageUrl = p.imageUrl ?? "";
        poi.description = p.description ?? "";
        poi.imageAlt = p.imageAlt ?? "";
        poi.author = p.author ?? "gelöschter User";
        poi.editor = p.editor ?? "gelöschter User";
        poi.created = p.created?.getTime() ?? Date.now();
        poi.edited = p.edited?.getTime() ?? poi.created;
        poi.trailPosition = [p.position1 ?? 0, p.position2 ?? 0];
        poi.questionType =
          p.questionType === "radio" ||
          p.questionType === "slider" ||
          p.questionType === "select"
            ? p.questionType
            : "radio";
        poi.questionText = p.questionText ?? "";
        poi.answerOptions = Array.isArray(p.answerOptions)
          ? p.answerOptions
          : [];
        poi.connectedMarker = p.connectedMarker ?? 0;
        poi.answer = Math.round(Number(p.answer ?? 0));
        if (poi.questionType === "slider") {
          const answerStep = Number(poi.answerOptions[2]);
          if (Number.isFinite(answerStep) && answerStep > 0) {
            poi.answer = Math.round(poi.answer / answerStep) * answerStep;
          }
        }
        poi.marker.setIcon(
          iconmaker({ color: colors.inactivePoi, size: sizes.inactivePoi }),
        );
        poiList.push(poi);
      });
      poiList.sort(compareTrailPosition);
    }

    loadingTrail--;
  }
  //function to save a single poi and its relation if nessecary
  async function poiToDatabase(heroPoi: number, foreignPoiMode: boolean) {
    loadingTrail++;
    if (waitToSave) {
      clearInterval(waitToSave);
      waitToSave = null as any;
    }
    let response;
    try {
      //sending the relattion data with the poi to upsert the relation if positionupdate = true
      response = await savePoi({
        id: foreignPoiMode ? foreignPoi[heroPoi].id : poiList[heroPoi].id,
        lat: foreignPoiMode ? foreignPoi[heroPoi].lat : poiList[heroPoi].lat,
        lng: foreignPoiMode ? foreignPoi[heroPoi].lng : poiList[heroPoi].lng,
        title: foreignPoiMode
          ? foreignPoi[heroPoi].title
          : poiList[heroPoi].title,
        description: foreignPoiMode
          ? foreignPoi[heroPoi].description
          : poiList[heroPoi].description,
        imageUrl: foreignPoiMode
          ? foreignPoi[heroPoi].imageUrl
          : poiList[heroPoi].imageUrl,
        imageAlt: foreignPoiMode
          ? foreignPoi[heroPoi].imageAlt
          : poiList[heroPoi].imageAlt,
      });
    } catch (err) {
      console.log(err);
      showFailureTooltip("Speichern gescheitert");
    }
    if (response) {
      if (foreignPoiMode) foreignPoi[heroPoi].id = response;
      else poiList[heroPoi].id = response;
    }
    if (poiPositionUpdate || isRally) {
      if (trailId !== "" && !foreignPoiMode) {
        try {
          await poiRelationtoDB([poiList[heroPoi]]);
        } catch (err) {
          console.log(err);
          showFailureTooltip("Speichern gescheitert");
        }
      }
    }
    poiPositionUpdate = false;
    loadingTrail--;
  }
  // function to upsert a whole lot of relations if the trail was changed
  async function poiRelationtoDB(poiInput: pointOfInterest[]) {
    if (isRally) {
      try {
        await saveRalleyQuestions(
          poiInput.map(
            (poi): PoiRelationData => ({
              trailId,
              poiId: poi.id,
              position1: poi.trailPosition[0],
              position2: poi.trailPosition[1],
              ...poi.getQuestionData(),
            }),
          ),
        );
      } catch (err) {
        console.log(err);
      }
    } else {
      let relationData: {
        trailId: string;
        poiId: string;
        position1: number;
        position2: number;
      }[] = [];
      poiInput.forEach((p) => {
        relationData.push({
          trailId: trailId,
          poiId: p.id,
          position1: p.trailPosition[0],
          position2: p.trailPosition[1],
        });
      });
      try {
        await saveTrailPoiRelation(relationData);
      } catch (err) {
        console.log(err);
      }
    }
  }
  //function to delete the poi from the trail and the poi itself when no relations remain
  async function deleteRelation() {
    if (foreignPoiMode) {
      console.log("cant delete relation in foreign poi mode");
      return;
    }
    if (waitToSave) {
      clearInterval(waitToSave);
      waitToSave = null as any;
    }
    const poi = poiList[heroPoi];
    poi.marker
      .setIcon(
        iconmaker({
          color: colors.poi,
          size: sizes.poi,
        }),
      )
      .off("dragend")
      .off("click")
      .off("contextmenu")
      .remove();
    foreignPoi.push(poi);

    poiList.splice(heroPoi, 1);
    for (let i = heroPoi; i < poiList.length; i++) {
      poiList[i].marker.setIcon(
        iconmaker({
          color: colors.poi,
          size: sizes.poi,
          number: i + 1,
        }),
      );
    }
    heroPoi = -1;
    if (trailId) {
      let response;
      try {
        response = await deleteTrailPoiRelation({
          trailId: trailId,
          poiId: poi.id,
        });
      } catch (err) {
        console.log(err);
      }
      if (response) {
        poi.trailConnections = response.filter((r) => r.id && r.title);
      }
    }
    return poi.trailConnections.length === 0;
  }

  async function poiDeleter(hero: number) {
    if (waitToSave) {
      clearInterval(waitToSave);
      waitToSave = null as any;
    }
    heroPoi = -1;
    try {
      await deletePoi(foreignPoi[hero].id);
    } catch (e) {
      console.log(e);
    } finally {
      foreignPoi[hero].destroy();
      foreignPoi[hero] = null as any;
      foreignPoi.splice(hero, 1);
    }
  }

  async function imageToBlobstorage(
    content: string,
    fileName: string,
    heroPoi: number,
  ) {
    if (
      !Number.isInteger(heroPoi) ||
      heroPoi < 0 ||
      heroPoi >= poiList.length
    ) {
      console.log(
        "heroPoi has to be a whole number between 0 and poiList.length - 1; " +
          heroPoi +
          " is not",
      );
      return;
    }
    if (
      (poiList[heroPoi].id === "" && foreignPoiMode) ||
      (foreignPoiMode && foreignPoi[heroPoi].id === "")
    ) {
      let timer = setInterval(() => {
        imageToBlobstorage(content, fileName, heroPoi);
        clearInterval(timer);
      }, 1000);
    } else {
      let imageUrl;
      try {
        imageUrl = await saveImage({
          content: content,
          fileName: fileName,
          oldImageUrl: foreignPoiMode
            ? foreignPoi[heroPoi].imageUrl
            : (poiList[heroPoi].imageUrl as string),
          poiId: foreignPoiMode ? foreignPoi[heroPoi].id : poiList[heroPoi].id,
        });
      } catch (err) {
        console.log(err);
      }
      if (imageUrl && foreignPoiMode) {
        foreignPoi[heroPoi].imageUrl = imageUrl;
      } else if (imageUrl) {
        poiList[heroPoi].imageUrl = imageUrl;
      }
    }
  }
  async function streetSearch(name: string) {
    const query = name.trim();
    if (!query || !map) {
      return;
    }

    const url = `https://nominatim.openstreetmap.org/search?format=geojson&street=${encodeURIComponent(query)}`;

    let response;
    try {
      response = await fetch(url, {
        headers: {
          Accept: "application/json",
        },
      });
      if (!response.ok) {
        throw new Error(`street search failed with status ${response.status}`);
      }
    } catch (e) {
      console.log("streetSearch() failed:", e);
      showFailureTooltip("Straßensuche fehlgeschlagen");
      return;
    }

    try {
      const data = (await response.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: { display_name?: string };
        }>;
      };

      const result = data.features?.[0];
      const coordinates = result?.geometry?.coordinates;
      if (!result || !coordinates || coordinates.length < 2) {
        showFailureTooltip("Keine passende Straße gefunden");
        return;
      }

      const [lng, lat] = coordinates;
      map.flyTo([lat, lng], 16, {
        animate: true,
        duration: 1.2,
      });
      streetSearchInput = "";
    } catch (e) {
      console.log("streetSearch() parse failed:", e);
      showFailureTooltip("Straßensuche fehlgeschlagen");
    }
  }

  const addTolerance = new Canvas({ tolerance: 5 });
  //function to make the map once the html is created
  function createMap(element: any) {
    map = new LeafletMap(element, { renderer: addTolerance }).setView(
      [52.54, 13.52],
      13,
    );

    const tiles = new TileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",

      {
        maxZoom: 19,

        attribution:
          '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    );
    tiles.addTo(map);
    map.getContainer().style.cursor = "all-scroll";

    return {
      destroy: () => {
        // dont litter
        map.remove();
        map = null as any;
      },
    };
  }
  //function to load the list of trails for the dropdown menu
  async function loadTrailList() {
    let result;
    try {
      result = await allTrails();
    } catch (err) {
      console.log(err);
    }

    if (result) {
      listofTrails = (result as any).map((trail: any) => ({
        ...trail,
        updated: trail.updated !== undefined ? trail.updated : trail.updated,
        author: trail.author ? trail.author : "gelöschter User",
        publishedRalley: trail.publishedRalley,
        isRalley: trail.isRalley,
      }));
      trailLoadingStatus = "Wanderweg auswählen";
    } else {
      trailLoadingStatus = "Laden gescheitert";
    }
  }

  async function findWaypointDistrict(lat: number, lng: number) {
    if (lat < -90 || lat > 90) {
      console.log("lat has to be between -90 and 90");
      return;
    }
    if (lng < -180 || lng > 180) {
      console.log("lng has bot be between -180 and 180");
      return;
    }
    const result = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=14`,
    );
    return result.json();
  }

  async function populateTrailMarkerLocationInfo(
    markerEntry: TrailMarkerEntry,
  ) {
    const { lat, lng } = markerEntry.getLatLng();
    const result = await findWaypointDistrict(lat, lng);
    const address = result?.address ?? {};

    markerEntry.borough = address.borough ?? markerEntry.borough;
    markerEntry.city =
      address.city ?? address.town ?? address.village ?? markerEntry.city;
    markerEntry.suburb = address.suburb ?? markerEntry.suburb;
  }

  //need to load a list of trails and session when we mount the page
  onMount(async () => {
    window.addEventListener(
      "wanderwege-navigation-settings",
      handleEditorNavigationSettings,
    );
    window.addEventListener("wanderwege-center-user-location", locateUserOnce);

    await loadTrailList();

    if (typeof window !== "undefined") {
      const mobileQuery = window.matchMedia("(max-width: 900px)");
      const touchQuery = window.matchMedia("(pointer: coarse)");

      const syncMedia = () => {
        isMobileLayout = mobileQuery.matches;
        isTouchDevice = touchQuery.matches || navigator.maxTouchPoints > 0;
        isMobileDevice = detectMobileDevice(navigator.userAgent);
      };
      syncMedia();
      mobileQuery.addEventListener("change", syncMedia);
      touchQuery.addEventListener("change", syncMedia);

      hasGeolocation = "geolocation" in navigator;

      if (navigator.mediaDevices?.enumerateDevices) {
        navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            const videoDevices = devices.filter((d) => d.kind === "videoinput");
            hasCamera = videoDevices.length > 0 || "ontouchstart" in window;
          })
          .catch(() => {
            hasCamera = "ontouchstart" in window;
          });
      } else {
        hasCamera = "ontouchstart" in window;
      }
    }
  });

  onDestroy(() => {
    locationTracker.stop();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("wanderwege-navigation-tracking-state", {
          detail: false,
        }),
      );
      window.removeEventListener(
        "wanderwege-navigation-settings",
        handleEditorNavigationSettings,
      );
      window.removeEventListener(
        "wanderwege-center-user-location",
        locateUserOnce,
      );
    }
  });
</script>

<svelte:window
  on:click={onPageClick}
  on:contextmenu={() => {
    if (deleteQuery) deleteQuery = false;
  }}
/>
<div class="alignment">
  <div class="map-column">
    <div
      id="map"
      role="presentation"
      use:createMap
      oncontextmenu={(e) => {
        //having right-click switch off all the waypoint adding
        e.preventDefault();
        if (makingTrail) {
          trailMakerSwitch("off");
        } else if (insertingWaypoint) {
          insertSwitch("off");
        } else if (creatingPoi) {
          poiCreatorSwitch("off");
        } else if (selectingForeignPoiArea !== "off") {
          foreignPoiAreaSwitch("off");
        } else {
          rightClickContextMenu(e);
        }
      }}
    >
      <div class="street-search-overlay">
        <form
          class="street-search-form"
          onsubmit={(e) => {
            e.preventDefault();
            streetSearch(streetSearchInput);
          }}
        >
          <input
            bind:value={streetSearchInput}
            type="text"
            placeholder="Straße suchen"
            aria-label="Straße suchen"
          />
          <button
            type="submit"
            disabled={streetSearchInput.trim().length === 0}
          >
            Suchen
          </button>
        </form>
      </div>
      <Legend
        editorMode={editing}
        {makingTrail}
        {poiList}
        {creatingPoi}
        {insertingWaypoint}
        {heromaker}
      />
      {#if pathFailureVisible}
        <div class="path-failure-tooltip" role="status">
          {failureTooltipMessage}
        </div>
      {/if}
    </div>
    <div class="map-footer">
      <p>{editorial}</p>
    </div>
    {#if isMobileDevice}
      <MobileControls
        {hasGeolocation}
        {isLocating}
        {editing}
        {makingTrail}
        {creatingPoi}
        {insertingWaypoint}
        {loadingTrail}
        hasUnsavedChanges={waitToSave !== null || trailUpdate}
        trails={listofTrails}
        onAddWaypointGPS={addWaypointAtGPS}
        onAddPoiGPS={addPoiAtGPS}
        onLoadTrail={(id) => {
          if (waitToSave) trailToDatabase();
          trailFromDB(id);
        }}
        onNewTrail={() => {
          if (waitToSave) trailToDatabase();
          titleModalMode = "trail";
          titleModalInitial = "Neuer Wanderweg";
          titleModalOpen = true;
          newTrail();
        }}
        onToggleMode={editorSwap}
        onSave={() => {
          if (editing === "trail") {
            trailToDatabase();
          } else if (editing === "poi" && heroPoi >= 0) {
            poiToDatabase(heroPoi, foreignPoiMode);
          }
        }}
        onCancelAction={() => {
          if (makingTrail) trailMakerSwitch("off");
          if (insertingWaypoint) insertSwitch("off");
          if (creatingPoi) poiCreatorSwitch("off");
        }}
      />
    {/if}
  </div>

  <div class="ui-panel">
    {#if loadingTrail != 0}
      <button disabled>Ladevorgang läuft</button>
    {:else}
      <button onpointerdown={editorSwap} class="block switch-btn">
        Modus: {editing === "trail" ? "Wanderweg" : "Sehenswürdigkeiten"} (wechseln)
      </button>
    {/if}

    {#if editing === "trail"}
      <TrailEditorPanel
        bind:trailTitle
        bind:trailDescription
        bind:published
        bind:isRally
        bind:isPublishedRally
        bind:deleteQuery
        bind:listofTrails
        bind:loadTrailQuery
        hasUnsavedChanges={waitToSave !== null}
        {loadingTrail}
        {trailId}
        {trail}
        {makingTrail}
        validationMarkerVisible={validateDirectionMarkerVisible}
        validationMarkerMessage={directionValidationMessage}
        goToValidationMarker={goToDirectionValidationMarker}
        trailMakerSwitch={() => trailMakerSwitch(makingTrail ? "off" : "on")}
        handleRallySwitch={() => {
          if (isRally) {
            poiList.forEach((p) => {
              p.findClosestWaypopint(trailMarkers);
              p.markerConnectionLine.addTo(map);
            });
          } else {
            poiList.forEach((p) => p.markerConnectionLine.remove());
          }
        }}
        newTrail={() => {
          if (isMobileLayout) {
            titleModalMode = "trail";
            titleModalInitial = "Neuer Wanderweg";
            titleModalOpen = true;
          }
          if (waitToSave) {
            trailToDatabase();
          }
          newTrail();
        }}
        {trailFromDB}
        scheduleTrailSave={() => {
          if (loadingTrail > 0) return;
          clearTimeout(waitToSave);
          waitToSave = setTimeout(() => trailToDatabase(), timeToSave);
        }}
        saveTrail={() => {
          if (waitToSave) {
            trailToDatabase();
          }
        }}
        confirmDeleteTrail={() => {
          if (waitToSave) {
            clearTimeout(waitToSave);
            waitToSave = null as any;
          }

          if (trailId !== "") {
            deleteTrail(trailId);
            listofTrails = listofTrails.filter((trail) => trail.id !== trailId);
          }
          newTrail();
        }}
      />
    {:else if editing === "poi"}
      <PoiEditorPanel
        bind:poiList
        bind:heroPoi
        bind:deleteQuery
        bind:showPoiEditor
        bind:foreignPoiMode
        bind:foreignPoi
        bind:keepForeignPoi
        disableSave={!waitToSave}
        {trailId}
        {creatingPoi}
        {loadingTrail}
        {primaryPoi}
        {isRally}
        {foreignModeSwap}
        {addPoiToTrail}
        foreignPoiAreaSelect={() => {
          foreignPoiAreaSwitch("on");
        }}
        {poiNearTrail}
        onRemoveRelation={deleteRelation}
        onSetPrimaryPoi={(poiId: string) => {
          primaryPoi = poiId;
          //needs explicit database interaction because we are in poi mod and this saves to trail
          setPrimaryPoi({ primaryPoiId: poiId, trailId });
        }}
        onSceduleSave={(index: number) => {
          if (waitToSave) {
            clearInterval(waitToSave);
          }
          waitToSave = setTimeout(() => {
            poiToDatabase(index, foreignPoiMode);
          }, timeToSave);
        }}
        onSave={(index: number) => {
          if (waitToSave) {
            poiToDatabase(index, foreignPoiMode);
          }
        }}
        onDelete={poiDeleter}
        onSelect={(poi: pointOfInterest) => heromaker(poi)}
        onCreate={() => poiCreatorSwitch(creatingPoi ? "off" : "on")}
        onUpload={(content: string, name: string, index: number) => {
          imageToBlobstorage(content, name, index);
        }}
      />
    {/if}
  </div>
</div>

<!--right-click / touch menu for editing the trail -->
<ContextMenu
  open={showClickMenu}
  position={menuPos}
  target={rightClickTargetType}
  trailStarted={trailTitle != "Namen Eintragen" && trailId != ""}
  {editing}
  bind:targetIndex={rightClickTargetIndex}
  markerCount={trailMarkers.length}
  isLoading={loadingTrail > 0}
  {hasGeolocation}
  onDeleteWaypoint={deleteWaypoint}
  {insertSwitch}
  onContinueTrail={() => {
    if (editing == "poi") {
      editorSwap();
    }
    trailMakerSwitch("on");
  }}
  onCreatePoi={() => {
    if (editing == "trail") {
      editorSwap();
    }
    poiCreatorSwitch("on");
  }}
  onMoveMarkerToGPS={moveMarkerToGPS}
  onInsertMarkerAtGPS={insertMarkerAtGPS}
  {hasCamera}
  canAddImage={rightClickTargetType === "poi" &&
    rightClickTargetIndex >= 0 &&
    poiList[rightClickTargetIndex]?.id !== ""}
  {cameraInput}
/>

<TitleModal
  open={titleModalOpen}
  mode={titleModalMode}
  initialTitle={titleModalInitial}
  {hasCamera}
  onSubmit={handleTitleModalSubmit}
  onClose={() => {
    titleModalOpen = false;
    pendingPoiLocation = null;
  }}
/>
<input
  bind:this={cameraInput}
  type="file"
  accept="image/*"
  capture="environment"
  class="hidden-file-input"
  onchange={handleCameraImage}
/>

<style>
  :global(.alignment button),
  :global(.context-menu button),
  :global(.modal-backdrop button) {
    transition:
      transform 140ms ease,
      box-shadow 140ms ease,
      filter 140ms ease;
  }

  @media (hover: hover) {
    :global(.alignment button:not(:disabled):hover),
    :global(.context-menu button:not(:disabled):hover),
    :global(.modal-backdrop button:not(:disabled):hover) {
      transform: translateY(-2px);
      box-shadow: 0 4px 10px rgba(15, 23, 42, 0.16);
      filter: brightness(1.04);
    }
  }

  :global(.alignment button:not(:disabled):active),
  :global(.context-menu button:not(:disabled):active),
  :global(.modal-backdrop button:not(:disabled):active) {
    transform: translateY(0) scale(0.97);
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.14);
    filter: brightness(0.97);
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.alignment button),
    :global(.context-menu button),
    :global(.modal-backdrop button) {
      transition: none;
    }

    :global(.alignment button:not(:disabled):hover),
    :global(.context-menu button:not(:disabled):hover),
    :global(.modal-backdrop button:not(:disabled):hover),
    :global(.alignment button:not(:disabled):active),
    :global(.context-menu button:not(:disabled):active),
    :global(.modal-backdrop button:not(:disabled):active) {
      transform: none;
    }
  }

  .alignment {
    display: flex;
    gap: 20px;
    align-items: stretch;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .ui-panel {
    width: min(420px, 32vw);
    flex: 0 0 min(420px, 32vw);
    max-height: 100%;
    overflow: auto;
  }

  .ui-panel :is(.block) {
    width: 100%;
    box-sizing: border-box;
  }

  /* rely on global UI styles in src/styles.css for .ui-panel, .block, .button, .switch-btn */

  .map-column {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    position: relative;
  }

  #map {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    height: 100%;
    width: 100%;
  }

  .street-search-overlay {
    position: absolute;
    top: 1rem;
    right: 1rem;
    z-index: 1200;
    pointer-events: none;
  }

  .street-search-form {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    background: rgba(255, 255, 255, 0.92);
    border: 1px solid rgba(15, 23, 42, 0.16);
    border-radius: 0.75rem;
    padding: 0.35rem 0.45rem;
    box-shadow: 0 8px 22px rgba(15, 23, 42, 0.12);
    pointer-events: auto;
  }

  .street-search-form input {
    width: min(220px, 36vw);
    min-width: 140px;
    border: none;
    background: transparent;
    color: #0f172a;
    font: inherit;
    padding: 0.45rem 0.5rem;
    outline: none;
  }

  .street-search-form button {
    border: none;
    border-radius: 0.5rem;
    background: #1d4ed8;
    color: white;
    padding: 0.5rem 0.8rem;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .street-search-form button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .path-failure-tooltip {
    position: absolute;
    top: 1rem;
    left: 50%;
    z-index: 2000;
    transform: translateX(-50%);
    padding: 0.65rem 0.9rem;
    border-radius: 0.4rem;
    background: rgba(75, 24, 24, 0.94);
    color: #fff;
    font-size: 0.9rem;
    line-height: 1.35;
    box-shadow: 0 8px 18px rgba(0, 0, 0, 0.24);
    pointer-events: none;
    white-space: nowrap;
    animation: path-failure-in 160ms ease-out;
  }

  @keyframes path-failure-in {
    from {
      opacity: 0;
      transform: translate(-50%, -0.35rem);
    }
    to {
      opacity: 1;
      transform: translate(-50%, 0);
    }
  }

  .map-footer {
    margin-top: 6px;
  }

  .map-footer p {
    margin: 0.5em 0;
  }

  @media (max-width: 900px) {
    .alignment {
      flex-direction: column;
      flex: 1 1 0;
      height: auto;
      min-height: 0;
      overflow: visible;
      gap: 12px;
      position: relative;
    }

    .map-column {
      flex: 1 0 0;
      width: 100%;
    }

    .ui-panel {
      position: absolute;
      top: 100%;
      left: 0;
      box-sizing: border-box;
      width: 100%;
      flex-basis: auto;
      max-height: none;
      overflow: visible;
    }

    #map {
      flex: 1 1 0;
      height: auto;
      min-height: 180px;
      width: 100%;
    }

    :global(.mobile-controls-bar) {
      margin-bottom: 0;
    }
  }
  .hidden-file-input {
    display: none;
  }
</style>
