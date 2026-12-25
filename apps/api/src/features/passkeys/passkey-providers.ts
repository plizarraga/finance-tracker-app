/**
 * Dónde está guardada una passkey, según su AAGUID: el identificador de quien la guarda. Salen de la lista de la comunidad,
 * https://github.com/passkeydeveloper/passkey-authenticator-aaguids. Uno que no está aquí se ve como «Passkey».
 */
const PROVIDERS: Record<string, string> = {
  "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "Contraseñas de Apple",
  "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "Contraseñas de Apple",
  "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Administrador de contraseñas de Google",
  "bada5566-a7aa-401f-bd96-45619a55120d": "1Password",
  "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden",
  "531126d6-e717-415c-9320-3d9aa6981239": "Dashlane",
  "50726f74-6f6e-5061-7373-50726f746f6e": "Proton Pass",
  "53414d53-554e-4700-0000-000000000000": "Samsung Pass",
  "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello",
  "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello",
  "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello",
};

export const providerOf = (aaguid: string | null): string | null => PROVIDERS[aaguid ?? ""] ?? null;
