import type { RedeemStatus } from "./inviteText";
import type { Claimed, Layout, Panel } from "./panel/panel";
import type { Place } from "./panel/places";
import type { Measurement, Room } from "./readings";
import type { Photo } from "./plants/photo";
import type { Identified, IdentifyInput, LogEntry, LogKind, PlantDetails, PlantsData, PlantSettings } from "./plants/plants";
import type { Removable } from "./remove";
import type { SparrowInfo } from "./setup/radio";

export type User = { id: string; email: string };
export type Role = "owner" | "member";
export type Household = { id: string; name: string; role: Role };
export type Member = { userId: string; role: Role; name: string | null };
export type Invite = { id: string; name: string; expiresAt: string };
/** Antwort von hans.register_sparrow */
export type Registered = { status: "ok" | "taken" | "full" | "limited"; minutes?: number };
export type Redeemed = { status: RedeemStatus; household_id?: string; minutes?: number };

/** Bereich „Pflanzen“. Hier darf jedes Mitglied alles. Demo und Probe: plants/memory.ts. */
export interface PlantApi {
  /** Ohne Migration 13 scheitert es mit kind „setup“, dann gibt es den Bereich nicht. */
  plants(householdId: string): Promise<PlantsData>;
  /** Neueste zuerst */
  plantLog(plantId: string): Promise<LogEntry[]>;
  /** Kurzlebige Adressen zum Anzeigen. Was fehlt, gibt es nicht. */
  photoUrls(paths: string[]): Promise<Record<string, string>>;
  /** Schickt das Foto oder den Artnamen an die KI. Nur nach Zustimmung aufrufen. */
  identify(householdId: string, input: IdentifyInput): Promise<Identified>;
  /** plantId erzeugt die App. Ein zweiter Versuch mit derselben ID legt nichts doppelt an. */
  addPlant(householdId: string, plantId: string, details: PlantDetails, photo?: Photo | null): Promise<void>;
  /** Nur genannte Felder ändern sich. photo null: Foto entfernen, ohne Angabe bleibt es. */
  updatePlant(householdId: string, plantId: string, details: Partial<PlantDetails>, photo?: Photo | null): Promise<void>;
  /** Löscht auch das Logbuch */
  removePlant(plantId: string): Promise<void>;
  /** Ein Eintrag je Pflanze, Foto nur bei einer einzelnen. Antwort: IDs in der Reihenfolge der Datenbank, für undoLog. */
  logPlants(householdId: string, plantIds: string[], kind: LogKind, extra?: { note?: string | null; photo?: Photo | null }): Promise<string[]>;
  /** Notiz oder Foto an einem eigenen Eintrag nachtragen. Er behält seine ID, nur Genanntes ändert sich. */
  updateLog(householdId: string, plantId: string, logId: string, extra: { note?: string; photo?: Photo }): Promise<void>;
  undoLog(logIds: string[]): Promise<void>;
  setPlantSettings(householdId: string, settings: PlantSettings): Promise<void>;
}

/** Alles, was die App vom Server braucht. Umsetzungen: api.supabase.ts, api.demo.ts und probe.ts. */
export interface Api extends PlantApi {
  // Anmeldung
  onUser(listener: (user: User | null) => void): () => void;
  /** password: Es ging kein Code raus, diese Adresse meldet sich mit signIn an (nur das Prüfer-Konto). */
  sendCode(email: string): Promise<"code" | "password">;
  verifyCode(email: string, code: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  // Lesen
  households(userId: string): Promise<Household[]>;
  /** Nur Sparrows. Was ein Panel selbst misst, steht bei panels(). */
  rooms(householdId: string): Promise<Room[]>;
  history(deviceId: string, since: string): Promise<Measurement[]>;
  members(householdId: string): Promise<Member[]>;
  invites(householdId: string): Promise<Invite[]>;
  panels(householdId: string): Promise<Panel[]>;
  /** Ortsname fürs Wetter, gilt für alle Panels des Haushalts. */
  weatherPlace(householdId: string): Promise<string | null>;
  /** Fragt Open-Meteo, nicht Hans' Server. */
  searchPlaces(text: string): Promise<Place[]>;
  // Ändern
  createHousehold(name: string): Promise<string>;
  renameHousehold(id: string, name: string): Promise<void>;
  renameRoom(room: Room, name: string): Promise<void>;
  /** Kann die Datenbank schon Sparrows anmelden? */
  canRegister(): Promise<boolean>;
  /** Nie für einen Sparrow, der schon dazugehört: überschreibt Raum und drinnen/draußen. */
  registerSparrow(householdId: string, sparrow: SparrowInfo, room: string, outdoor: boolean): Promise<Registered>;
  claimPanel(householdId: string, code: string, room: string): Promise<Claimed>;
  setPanel(id: string, layout: Layout, rooms: string[]): Promise<void>;
  setWeatherPlace(householdId: string, place: Place): Promise<void>;
  /** Sparrow oder Panel: Raum ändern. */
  updateDevice(id: string, room: string, outdoor: boolean): Promise<void>;
  /** Nein bei Geräten ohne eigenen Schlüssel. Wirft nie: Lässt es sich nicht klären, null. */
  canRemove(id: string): Promise<Removable>;
  /** Sparrow oder Panel. Löscht auch den Verlauf. */
  removeDevice(id: string): Promise<void>;
  createInvite(householdId: string, name: string): Promise<{ id: string; token: string }>;
  revokeInvite(id: string): Promise<"revoked" | "used">;
  redeemInvite(token: string): Promise<Redeemed>;
  /** Eigener Name für die anderen im Haushalt */
  setMyName(householdId: string, name: string): Promise<void>;
  removeMember(householdId: string, userId: string): Promise<void>;
  leaveHousehold(id: string): Promise<void>;
  deleteAccount(): Promise<void>;
}
