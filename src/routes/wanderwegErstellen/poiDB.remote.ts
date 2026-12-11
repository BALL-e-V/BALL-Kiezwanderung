import { command, query } from "$app/server";
import * as v from "valibot";
import { poi, trailsToPoi, hikingTrails } from "$lib/server/db/trails.schema";
import { user } from "$lib/server/db/auth.schema";
import { db } from "$lib/server/db";
import { aliasedTable } from "drizzle-orm";
import {
  and,
  eq,
  gte,
  isNull,
  lte,
  or,
} from "drizzle-orm/sql/expressions/conditions";
import { sql } from "drizzle-orm/sql/sql";
import { getStorageProvider } from "$lib/server/blob-storage";
import { ensureAccess, getAuthenticatedUser } from "$lib/authorization";

type createPoi = typeof poi.$inferInsert;
const editor = aliasedTable(user, "editor");

export const savePoi = command(
  v.object({
    title: v.string(),
    imageUrl: v.string(),
    description: v.string(),
    lat: v.pipe(v.number(), v.minValue(-90), v.maxValue(90)),
    lng: v.pipe(v.number(), v.minValue(-180), v.maxValue(180)),
    id: v.string(),
    imageAlt: v.string(),
  }),
  async (data) => {
    const user = getAuthenticatedUser();
    ensureAccess(user, "trailMaking");

    if (data.id === "") {
      //create new Poi when it has no id and therefore isnt in the db
      const newpoi: createPoi = {
        title: data.title,
        imageUrl: data.imageUrl,
        description: data.description,
        latitude: data.lat,
        longitude: data.lng,
        author: user.id,
        editor: user.id,
        imageAlt: data.imageAlt,
      };
      try {
        const result = await db.insert(poi).values(newpoi).$returningId();
        data.id = result[0].id;
      } catch (error) {
        throw error;
      }
    } else {
      //update existing Poi with the given id
      try {
        await db
          .update(poi)
          .set({
            title: data.title,
            imageUrl: data.imageUrl,
            description: data.description,
            latitude: data.lat,
            longitude: data.lng,
            editor: user.id,
          })
          .where(eq(poi.id, data.id));
      } catch (error) {
        throw error;
      }
    }
    return data.id;
  },
);
//i need the capability to upsert an aray of relations if a trail gets updated
export const saveTrailPoiRelation = command(
  v.array(
    v.object({
      trailId: v.string(),
      poiId: v.string(),
      position1: v.number(),
      position2: v.number(),
    }),
  ),
  async (data) => {
    ensureAccess(getAuthenticatedUser(), "trailMaking");

    const values = data.map((item) => {
      return {
        trailId: item.trailId,
        poiId: item.poiId,
        position1: item.position1,
        position2: item.position2,
      };
    });

    try {
      await db
        .insert(trailsToPoi)
        .values(values)
        .onDuplicateKeyUpdate({
          set: {
            position1: sql`values(position1)`,
            position2: sql`values(position2)`,
          },
        });
    } catch (error) {
      throw error;
    }
  },
);
//save the relation and data for a ralley question
export const saveRalleyQuestions = command(
  v.array(
    v.object({
      trailId: v.string(),
      poiId: v.string(),
      position1: v.number(),
      position2: v.number(),
      questionType: v.pipe(v.string(), v.values(["radio", "slider", "select"])),
      questionText: v.string(),
      answerOptions: v.array(v.string()),
      answer: v.number(),
    }),
  ),
  async (data) => {
    ensureAccess(getAuthenticatedUser(), "trailMaking");
    const values = data.map((item) => {
      return {
        trailId: item.trailId,
        poiId: item.poiId,
        position1: item.position1,
        position2: item.position2,
        questionType: item.questionType,
        questionText: item.questionText,
        answerOptions: item.answerOptions,
        answer: item.answer,
      };
    });

    try {
      await db
        .insert(trailsToPoi)
        .values(values)
        .onDuplicateKeyUpdate({
          set: {
            position1: sql`values(position1)`,
            position2: sql`values(position2)`,
            questionType: sql`values(questionType)`,
            questionText: sql`values(questionText)`,
            answerOptions: sql`values(answerOptions)`,
            answer: sql`values(answer)`,
          },
        });
    } catch (error) {
      throw error;
    }
  },
);

//delete the relation and if no relatiosn remain the poi
export const deleteTrailPoiRelation = command(
  v.object({
    trailId: v.string(),
    poiId: v.string(),
  }),
  async (data) => {
    ensureAccess(getAuthenticatedUser(), "trailMaking");
    try {
      await db
        .delete(trailsToPoi)
        .where(
          and(
            eq(trailsToPoi.trailId, data.trailId),
            eq(trailsToPoi.poiId, data.poiId),
          ),
        );
      const remainingRelations = await db
        .select({ title: hikingTrails.title, id: hikingTrails.id })
        .from(trailsToPoi)
        .leftJoin(hikingTrails, eq(trailsToPoi.trailId, hikingTrails.id))
        .where(eq(trailsToPoi.poiId, data.poiId));
      return remainingRelations;
    } catch (error) {
      throw error;
    }
  },
);

export const saveImage = command(
  v.object({
    fileName: v.string(),
    poiId: v.string(),
    oldImageUrl: v.string(),
    content: v.string(), // Base64 string
  }),
  async (imageData) => {
    ensureAccess(getAuthenticatedUser(), "trailMaking");

    try {
      const base64Data = imageData.content.includes("base64,")
        ? imageData.content.split("base64,")[1]
        : imageData.content;
      const buffer = Buffer.from(base64Data, "base64");

      const imagePath = `cms/poiImages/${imageData.poiId}-${imageData.fileName}`;

      const provider = getStorageProvider();

      if (imageData.oldImageUrl && imageData.oldImageUrl !== "") {
        await provider.delete(imageData.oldImageUrl);
      }

      const url = await provider.put(imagePath, buffer);
      try {
        await db
          .update(poi)
          .set({ imageUrl: url })
          .where(eq(poi.id, imageData.poiId));
      } catch (error) {
        throw error;
      }

      return url;
    } catch (error) {
      throw error;
    }
  },
);

export const deletePoi = command(v.string(), async (id) => {
  ensureAccess(getAuthenticatedUser(), "trailMaking");
  try {
    const poiImage = await db
      .select({ imageUrl: poi.imageUrl })
      .from(poi)
      .where(eq(poi.id, id));
    if (poiImage[0].imageUrl && poiImage[0].imageUrl !== "") {
      const provider = getStorageProvider();
      await provider.delete(poiImage[0].imageUrl);
    }

    await db.delete(trailsToPoi).where(eq(trailsToPoi.poiId, id));

    await db.delete(poi).where(eq(poi.id, id));
  } catch (error) {
    throw error;
  }
});

export const setPrimaryPoi = command(
  v.object({
    trailId: v.string(),
    primaryPoiId: v.string(),
  }),
  async (data) => {
    try {
      await db
        .update(hikingTrails)
        .set({ primaryPoi: data.primaryPoiId })
        .where(eq(hikingTrails.id, data.trailId));
    } catch (error) {
      throw error;
    }
  },
);

export const loadForeignPoi = command(
  v.array(
    v.object({
      north: v.number(),
      south: v.number(),
      west: v.number(),
      east: v.number(),
    }),
  ),
  async (data) => {
    ensureAccess(getAuthenticatedUser(), "trailMaking");

    if (data.length === 0) return [];

    const bounds = data.map(({ north, south, west, east }) =>
      and(
        gte(poi.latitude, south),
        lte(poi.latitude, north),
        gte(poi.longitude, west),
        lte(poi.longitude, east),
      ),
    );

    const rows = await db
      .select({
        poi,
        author: user.name,
        editor: editor.name,
        trailId: hikingTrails.id,
        trailTitle: hikingTrails.title,
      })
      .from(poi)
      .leftJoin(trailsToPoi, eq(trailsToPoi.poiId, poi.id))
      .leftJoin(hikingTrails, eq(trailsToPoi.trailId, hikingTrails.id))
      .leftJoin(user, eq(user.id, poi.author))
      .leftJoin(editor, eq(editor.id, poi.editor))
      .where(or(...bounds));

    const foreignPois = new Map<
      string,
      Omit<(typeof rows)[number]["poi"], "author" | "editor"> & {
        author: string | null;
        editor: string | null;
        trailConnections: { id: string | null; title: string | null }[];
      }
    >();

    for (const row of rows) {
      let foreignPoi = foreignPois.get(row.poi.id);
      if (!foreignPoi) {
        foreignPoi = {
          ...row.poi,
          author: row.author,
          editor: row.editor,
          trailConnections: [],
        };
        foreignPois.set(row.poi.id, foreignPoi);
      }
      if (row.trailId && row.trailTitle) {
        foreignPoi.trailConnections.push({
          id: row.trailId,
          title: row.trailTitle,
        });
      }
    }

    return Array.from(foreignPois.values());
  },
);

export const loadOrphanedPoi = command(
  v.object({
    north: v.number(),
    south: v.number(),
    west: v.number(),
    east: v.number(),
  }),
  async (bounds) => {
    ensureAccess(getAuthenticatedUser(), "trailMaking");

    const rows = await db
      .select({
        poi,
        author: user.name,
        editor: editor.name,
      })
      .from(poi)
      .leftJoin(trailsToPoi, eq(trailsToPoi.poiId, poi.id))
      .leftJoin(user, eq(user.id, poi.author))
      .leftJoin(editor, eq(editor.id, poi.editor))
      .where(
        and(
          gte(poi.latitude, bounds.south),
          lte(poi.latitude, bounds.north),
          gte(poi.longitude, bounds.west),
          lte(poi.longitude, bounds.east),
          isNull(trailsToPoi.poiId),
        ),
      );

    return rows.map((row) => ({
      ...row.poi,
      author: row.author,
      editor: row.editor,
    }));
  },
);
