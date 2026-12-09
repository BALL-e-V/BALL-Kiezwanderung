import { Marker, LatLng, Map, Polyline } from "leaflet";
import { iconmaker } from "./util";
import { wanderwegErstellenConfig } from "./config";

const { colors, sizes } = wanderwegErstellenConfig;
type questionType = "radio" | "slider" | "select";

export class pointOfInterest {
  //caption
  title = $state("Foto");
  imageUrl = $state("");
  description = $state("");
  imageAlt = $state("");
  //keeping lat and lng separately to write them into the database later
  lat: number;
  lng: number;
  //serial uuid assigned by the database
  id = $state("");
  //leaflet marker to display the poi on the map and for interaction
  marker: Marker;
  // the position of the polyline in trail, and the position of the latlng in the latlng array of the polyline which is closest to the point of interest
  trailPosition = [0, 0];
  author = "";
  editor = "";
  created = new Date(Date.now());
  edited = new Date(Date.now());
  questionType: questionType = $state("radio");
  questionText = $state("");
  answerOptions: string[] = $state([]);
  answer = $state(0) as number;
  connectedMarker = 0;
  markerConnectionLine = new Polyline([[0, 0]]);
  trailConnections: { id: string | null; title: string | null }[] = [];

  constructor(
    //the poi needs at least a position on the map, the map element and a caption to be displayed in the list
    map: Map,
    latlng: { lat: number; lng: number },
    id?: string,
  ) {
    this.lat = latlng.lat;
    this.lng = latlng.lng;
    this.marker = new Marker(latlng, { draggable: false });

    this.marker.addTo(map);
    if (id) {
      this.id = id;
      this.marker.setIcon(
        iconmaker({ color: colors.poi, size: sizes.poi, id }),
      );
    } else {
      this.marker.setIcon(iconmaker({ color: colors.poi, size: sizes.poi }));
    }
  }
  //position of the closest coordinate in the array of latlngs of the polylines in the trail, saved as the position of the poi in the trail for sorting and display purposes
  positionInTrail(trail: Polyline[]) {
    let latlngs: LatLng[];
    let distance = 1000;
    let d: number;
    for (let i = 0; i < trail.length; i++) {
      latlngs = trail[i].getLatLngs() as LatLng[];
      for (let j = 0; j < latlngs.length; j++) {
        d = this.marker.getLatLng().distanceTo(latlngs[j]);
        if (distance > d) {
          distance = d;
          this.trailPosition = [i, j];
        }
      }
    }
  }
  //adding a poi in the list in its correct position accoding to its position on the trail

  findClosestWaypopint(trailMarkers: Marker[]) {
    let distance = 1000;
    let latlng = { lat: this.lat, lng: this.lng };

    trailMarkers.forEach((m, i) => {
      const markerDistance = m.getLatLng().distanceTo(latlng);
      if (markerDistance < distance) {
        distance = markerDistance;
        this.connectedMarker = i;
      }
    });

    this.markerConnectionLine.setLatLngs([
      latlng,
      trailMarkers[this.connectedMarker].getLatLng(),
    ]);
    if (distance > 50) {
      this.markerConnectionLine.setStyle({ color: "red" });
    } else {
      this.markerConnectionLine.setStyle({ color: "black" });
    }

    return distance;
  }

  getQuestionData() {
    const answerOptions: string[] = [];
    this.answerOptions.forEach((o) => {
      answerOptions.push(o.toString());
    });
    return {
      questionType: this.questionType,
      questionText: this.questionText,
      answerOptions: answerOptions,
      answer: this.answer,
      connectedMarker: this.connectedMarker,
    };
  }

  destroy() {
    this.marker.remove();
    this.marker.off("click").off("dragend").off("contextmenu");
    this.marker = null as any;
    this.markerConnectionLine.remove();
    this.markerConnectionLine = null as any;
  }
}
