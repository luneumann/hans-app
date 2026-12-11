import type { RedeemStatus } from "./inviteText";
import type { Measurement, Room } from "./readings";

export type User = { id: string; email: string };
export type Role = "owner" | "member";
export type Household = { id: string; name: string; role: Role };
export type Member = { userId: string; role: Role; name: string | null };
export type Invite = { id: string; name: string; expiresAt: string };
/** Antwort von hans.claim_device */
export type Claimed = { status: "ok" | "unknown" | "taken" | "limited"; device_id?: string; kind?: "sparrow" | "display"; minutes?: number };
export type Redeemed = { status: RedeemStatus; household_id?: string; minutes?: number };

/** Alles, was die App vom Server braucht. Umsetzungen: api.supabase.ts und api.demo.ts. */
export interface Api {
  // Anmeldung
  onUser(listener: (user: User | null) => void): () => void;
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
  // Lesen
  households(userId: string): Promise<Household[]>;
  rooms(householdId: string): Promise<Room[]>;
  history(deviceId: string, since: string): Promise<Measurement[]>;
  members(householdId: string): Promise<Member[]>;
  invites(householdId: string): Promise<Invite[]>;
  // Ändern
  createHousehold(name: string): Promise<string>;
  renameHousehold(id: string, name: string): Promise<void>;
  renameRoom(room: Room, name: string): Promise<void>;
  claimDevice(code: string, householdId: string, room: string, outdoor: boolean): Promise<Claimed>;
  updateDevice(id: string, room: string, outdoor: boolean): Promise<void>;
  /** Löscht auch den Verlauf. */
  removeDevice(id: string): Promise<void>;
  createInvite(householdId: string, name: string): Promise<{ id: string; token: string }>;
  revokeInvite(id: string): Promise<"revoked" | "used">;
  redeemInvite(token: string): Promise<Redeemed>;
  removeMember(householdId: string, userId: string): Promise<void>;
  leaveHousehold(id: string): Promise<void>;
  deleteAccount(): Promise<void>;
}
