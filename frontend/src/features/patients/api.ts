import { APIRequestError, apiGet, apiMutation } from "@/lib/api-client";

export type IdentityType = "NIC" | "PASSPORT";
export type Gender = "MALE" | "FEMALE" | "OTHER" | "UNDISCLOSED";

export type Patient = {
  id: string;
  patientCode: string;
  displayName: string;
  birthDate: string | null;
  gender: Gender | null;
  phone: string | null;
  address: string | null;
  postalCode: string | null;
  identity: { type: IdentityType; value: string } | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

type StaffSession = {
  staffId: string;
  roles: string[];
  csrfToken: string;
  expiresAt: string;
};

export type PatientDraft = {
  displayName: string;
  birthDate: string;
  gender: Gender;
  phone: string | null;
  address: string | null;
  postalCode: string | null;
  identity: Patient["identity"];
};

export type PatientChanges = {
  version: number;
  displayName?: string;
  birthDate?: string | null;
  gender?: Gender;
  phone?: string | null;
  address?: string | null;
  postalCode?: string | null;
  identity?: Patient["identity"];
};

export async function getReceptionSession(): Promise<StaffSession> {
  const session = await apiGet<StaffSession>("/auth/session");
  if (!session.roles.includes("receptionist")) {
    throw new APIRequestError(403, "forbidden", "Patient demographics access is not available for this account.");
  }
  return session;
}

export async function searchPatients(query: string): Promise<Patient[]> {
  const response = await apiGet<{ items: Patient[] }>(`/patients?q=${encodeURIComponent(query)}`);
  return response.items;
}

export function getPatient(id: string): Promise<Patient> {
  return apiGet<Patient>(`/patients/${encodeURIComponent(id)}`);
}

export function confirmNoIDIdentity(displayName: string, birthDate: string, phone: string, postalCode: string): Promise<Patient> {
  return apiMutation<Patient>("/patient-identity-confirmations", { displayName, birthDate, phone, postalCode });
}

export function registerPatient(input: PatientDraft): Promise<Patient> {
  return apiMutation<Patient>("/patients", input, "POST");
}

export function updatePatient(id: string, input: PatientChanges): Promise<Patient> {
  return apiMutation<Patient>(`/patients/${encodeURIComponent(id)}`, input, "PATCH");
}
