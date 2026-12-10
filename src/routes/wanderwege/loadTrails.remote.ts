import { command } from "$app/server";
import * as v from "valibot";
import { hikingTrails, trailsToPoi, poi } from '$lib/server/db/trails.schema';
import { db } from "$lib/server/db";
import { and, eq, inArray, or } from "drizzle-orm";



export const initialLoadTrails = command(
    async () => {
        const trailFields = {
            title:hikingTrails.title,
            id:hikingTrails.id,
            imageUrl:poi.imageUrl,
            imageAlt:poi.imageAlt,
            description:hikingTrails.description,
            districts:hikingTrails.districts,
            length:hikingTrails.length,
            neLat:hikingTrails.neBoundLat,
            neLng:hikingTrails.neBoundLng,
            swLat:hikingTrails.swBoundLat,
            swLng:hikingTrails.swBoundLng,
            startLat:hikingTrails.startLat,
            startLng:hikingTrails.startLng,
            endLat:hikingTrails.endLat,
            endLng:hikingTrails.endLng,
            published:hikingTrails.published,
            publishedRally:hikingTrails.publishedRalley,
        };

        const trails = await db.select({
            ...trailFields,
            trail:hikingTrails.trail,
        }).from(hikingTrails)
            .where(or(
                eq(hikingTrails.published, true),
                eq(hikingTrails.publishedRalley, true),
            ))
            .leftJoin(poi, eq(poi.id, hikingTrails.primaryPoi));

        const trailIds = trails.map((trail) => trail.id);
        const poiRows = trailIds.length > 0
            ? await db.select({
                trailId: trailsToPoi.trailId,
                title: poi.title,
                imageUrl: poi.imageUrl,
                imageAlt: poi.imageAlt,
            })
                .from(trailsToPoi)
                .leftJoin(poi, eq(poi.id, trailsToPoi.poiId))
                .where(inArray(trailsToPoi.trailId, trailIds))
            : [];
        const poiTitlesByTrailId = new Map<string, string[]>();
        const poiImagesByTrailId = new Map<string, Array<{
            title: string;
            imageUrl?: string | null;
            imageAlt?: string | null;
        }>>();
        for (const row of poiRows) {
            if (!row.title) continue;
            const titles = poiTitlesByTrailId.get(row.trailId) ?? [];
            titles.push(row.title);
            poiTitlesByTrailId.set(row.trailId, titles);
            const poiImages = poiImagesByTrailId.get(row.trailId) ?? [];
            poiImages.push({
                title: row.title,
                imageUrl: row.imageUrl,
                imageAlt: row.imageAlt,
            });
            poiImagesByTrailId.set(row.trailId, poiImages);
        }
        const addPoiTitles = <T extends { id: string }>(trail: T) => ({
            ...trail,
            poiTitles: poiTitlesByTrailId.get(trail.id) ?? [],
            poiImages: poiImagesByTrailId.get(trail.id) ?? [],
        });

        return trails.map(addPoiTitles);
    }
)
export const getTrailData = command(v.string(), async (trailId) => {
    const rows = await db.select({
        poiId: trailsToPoi.poiId,
        title: poi.title,
        imageUrl: poi.imageUrl,
        description: poi.description,
        lat: poi.latitude,
        lng: poi.longitude,
        imageAlt: poi.imageAlt,
        id: poi.id,
        position1: trailsToPoi.position1,
        position2: trailsToPoi.position2,
        questionType: trailsToPoi.questionType,
        questionText: trailsToPoi.questionText,
        answerOptions: trailsToPoi.answerOptions,
        answer: trailsToPoi.answer,
        connectedMarker: trailsToPoi.connectedMarker,
        directions: hikingTrails.directions,
        reverseDirections: hikingTrails.reverseDirections,
    })
        .from(hikingTrails)
        .leftJoin(trailsToPoi, eq(trailsToPoi.trailId, hikingTrails.id))
        .leftJoin(poi, eq(trailsToPoi.poiId, poi.id))
        .where(and(
            eq(hikingTrails.id, trailId),
            or(
                eq(hikingTrails.published, true),
                eq(hikingTrails.publishedRalley, true),
            ),
        ));

    const trail = rows[0];
    return {
        pois: rows
            .filter((row) => row.poiId !== null)
            .map(({ poiId, directions, reverseDirections, ...poiData }) => poiData),
        directions: trail?.directions ?? null,
        reverseDirections: trail?.reverseDirections ?? null,
    };
});
