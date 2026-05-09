import { openDB } from "idb";
import type { StudioProject } from "./projectTypes";

const DB_NAME = "subtitle-review-studio";
const STORE_NAME = "projects";

async function db() {
  return openDB(DB_NAME, 1, {
    upgrade(database) {
      database.createObjectStore(STORE_NAME, { keyPath: "id" });
    },
  });
}

export async function saveProject(project: StudioProject): Promise<void> {
  const database = await db();
  await database.put(STORE_NAME, { ...project, updatedAt: new Date().toISOString() });
}

export async function loadProject(id: string): Promise<StudioProject | undefined> {
  const database = await db();
  return database.get(STORE_NAME, id);
}

export async function listProjects(): Promise<StudioProject[]> {
  const database = await db();
  return database.getAll(STORE_NAME);
}

export async function clearProjects(): Promise<void> {
  const database = await db();
  await database.clear(STORE_NAME);
}
